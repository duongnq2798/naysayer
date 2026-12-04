/**
 * Treasury agent (docs/SPEC.md §7). One cycle:
 *   observe (vault balances, oracle, pool quotes) -> Claude proposes -> pay Naysayer for a verdict (x402)
 *   -> vault.execute(intent, verdict, sig) with the executor key.
 * The LLM only chooses direction and size. Token addresses, the router, the minimum output (oracle floor),
 * the nonce and the deadline are set by code; the vault and Naysayer enforce the rest.
 * Usage: tsx src/run.ts once|loop [--submit-denied] [--api URL | --ens name]
 */
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { readFileSync } from "node:fs";
import { config } from "dotenv";
import { Anthropic } from "@anthropic-ai/sdk";
import { z } from "zod";
import { createPublicClient, createWalletClient, decodeEventLog, encodeFunctionData, http, type Address, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { HEDERA_TESTNET, IntentSchema, naysayerVaultAbi, reasonName, toSolidityIntent } from "@naysayer/core";
import { impliedOut, readOracle, rpc } from "@naysayer/guard";
import { Naysayer, NaysayerError } from "naysayer";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
config({ path: resolve(ROOT, ".env"), quiet: true });
const need = (k: string) => process.env[k] ?? (() => { throw new Error(`missing env ${k}`); })();
const argv = process.argv.slice(2);
const flag = (k: string) => argv.includes(`--${k}`);
const arg = (k: string) => (argv.indexOf(`--${k}`) >= 0 ? argv[argv.indexOf(`--${k}`) + 1] : undefined);

const T = HEDERA_TESTNET.tokens;
const dep = JSON.parse(readFileSync(resolve(ROOT, "deployments/hedera-testnet.json"), "utf8"));
const vault = dep.vault.address as Address;
const chain = { id: 296, name: "Hedera Testnet", nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 }, rpcUrls: { default: { http: [HEDERA_TESTNET.rpc] } } } as const;
const key = need("TREASURY_AGENT_PRIVATE_KEY");
const account = privateKeyToAccount((key.startsWith("0x") ? key : `0x${key}`) as Hex);
const wallet = createWalletClient({ account, chain, transport: http(HEDERA_TESTNET.rpc) });
const pub = createPublicClient({ chain, transport: http(HEDERA_TESTNET.rpc) });

const Proposal = z.object({
  action: z.enum(["SWAP", "HOLD"]),
  direction: z.enum(["WHBAR_TO_USDC", "USDC_TO_WHBAR"]).optional(),
  amount: z.number().positive().optional(), // in whole tokens of the token being sold
  rationale: z.string().max(280),
});
type Proposal = z.infer<typeof Proposal>;

async function observe() {
  const bal = async (t: Address) =>
    (await rpc.readContract({ address: t, abi: [{ name: "balanceOf", type: "function", stateMutability: "view", inputs: [{ type: "address" }], outputs: [{ type: "uint256" }] }] as const, functionName: "balanceOf", args: [vault] })) as bigint;
  const [whbar, usdc, o, nonce] = await Promise.all([
    bal(T.WHBAR.address),
    bal(T.USDC_SS.address),
    readOracle(),
    rpc.readContract({ address: vault, abi: naysayerVaultAbi, functionName: "nonce" }) as Promise<bigint>,
  ]);
  const hbarUsd = (Number(whbar) / 1e8) * o.price;
  const usdcUsd = Number(usdc) / 1e6;
  return { whbar, usdc, nonce, oracle: o, hbarUsd, usdcUsd, hbarWeight: hbarUsd / (hbarUsd + usdcUsd || 1) };
}

async function propose(s: Awaited<ReturnType<typeof observe>>): Promise<Proposal & { by: string }> {
  const facts = {
    vault: { WHBAR: Number(s.whbar) / 1e8, USDC: Number(s.usdc) / 1e6 },
    oracle: { hbarUsd: s.oracle.price, ageSec: s.oracle.ageSec },
    valueUsd: { hbar: +s.hbarUsd.toFixed(4), usdc: +s.usdcUsd.toFixed(4) },
    hbarWeight: +s.hbarWeight.toFixed(3),
    policy: { targetHbarWeight: 0.5, band: 0.1, maxPerTrade: { WHBAR: 5, USDC: 10 } },
  };
  const fallback = (): Proposal & { by: string } => {
    if (s.hbarWeight > 0.6) return { action: "SWAP", direction: "WHBAR_TO_USDC", amount: Math.min(2, Number(s.whbar) / 1e8), rationale: "HBAR weight above the band; trim toward 50/50.", by: "rule" };
    if (s.hbarWeight < 0.4) return { action: "SWAP", direction: "USDC_TO_WHBAR", amount: Math.min(1, Number(s.usdc) / 1e6), rationale: "HBAR weight below the band; add toward 50/50.", by: "rule" };
    return { action: "HOLD", rationale: "Weights are inside the band.", by: "rule" };
  };
  if (!process.env.ANTHROPIC_API_KEY) return fallback();
  try {
    const res = await new Anthropic().messages.create(
      {
        model: "claude-haiku-5-5",
        max_tokens: 3000,
        output_config: { effort: "low" },
        system:
          'You manage a small two-asset treasury (WHBAR and USDC) on Hedera testnet. Keep the HBAR weight (valued at the oracle price) near the target, trading only when it is outside the band, and never above the per-trade caps. Reply with ONLY a JSON object: {"action":"SWAP"|"HOLD","direction":"WHBAR_TO_USDC"|"USDC_TO_WHBAR","amount":<whole tokens of the token you sell>,"rationale":"<= 200 chars"}.',
        messages: [{ role: "user", content: JSON.stringify(facts) }],
      },
      { timeout: 30_000 },
    );
    const text = res.content.flatMap((b) => (b.type === "text" ? [b.text] : [])).join("");
    const p = Proposal.parse(JSON.parse(text.slice(text.indexOf("{"), text.lastIndexOf("}") + 1)));
    return { ...p, by: "claude-haiku-5-5" };
  } catch (e) {
    console.log(`  proposer unavailable (${(e as Error).message.slice(0, 80)}); using the rule`);
    return fallback();
  }
}

async function cycle(ns: Naysayer) {
  const s = await observe();
  console.log(`\n[observe] vault ${Number(s.whbar) / 1e8} WHBAR ($${s.hbarUsd.toFixed(3)}) + ${Number(s.usdc) / 1e6} USDC · HBAR weight ${(s.hbarWeight * 100).toFixed(1)}% · oracle $${s.oracle.price} (${s.oracle.ageSec}s old)`);
  const p = await propose(s);
  console.log(`[propose] ${p.by}: ${p.action} ${p.direction ?? ""} ${p.amount ?? ""} — ${p.rationale}`);
  if (p.action === "HOLD" || !p.direction || !p.amount) return;

  const sell = p.direction === "WHBAR_TO_USDC" ? T.WHBAR : T.USDC_SS;
  const buy = p.direction === "WHBAR_TO_USDC" ? T.USDC_SS : T.WHBAR;
  const amountIn = BigInt(Math.floor(p.amount * 10 ** sell.decimals));
  const minAmountOut = impliedOut(sell.address, buy.address, amountIn, s.oracle.answer); // the oracle price is the floor
  const input = {
    chain: "hedera:testnet" as const,
    vault,
    kind: "SWAP_EXACT_IN" as const,
    tokenIn: sell.address,
    tokenOut: buy.address,
    amountIn: amountIn.toString(),
    minAmountOut: minAmountOut.toString(),
    target: HEDERA_TESTNET.saucerswap.router.address,
    poolFee: 3000,
    nonce: s.nonce.toString(),
    deadline: Math.floor(Date.now() / 1000) + 300,
    memo: p.rationale,
  };

  let v;
  try {
    v = await ns.check(input);
  } catch (e) {
    return console.log(`[guard] unavailable: ${e instanceof NaysayerError ? `${e.status} ${JSON.stringify(e.body)}` : (e as Error).message} -> not trading`);
  }
  console.log(`[guard] ${v.granted ? "GRANTED" : "DENIED"} ${v.reasonName} · paid ${v.payment?.transaction ?? "?"} · ${v.hcs.url}`);
  if (!v.granted) console.log(`        ${v.explanation}`);
  if (!v.granted && !flag("submit-denied")) return;

  const it = IntentSchema.parse(input);
  const data = encodeFunctionData({
    abi: naysayerVaultAbi,
    functionName: "execute",
    args: [toSolidityIntent(it), { ...v.verdict, issuedAt: BigInt(v.verdict.issuedAt), hcsSeq: BigInt(v.verdict.hcsSeq), hcsTopic: BigInt(v.verdict.hcsTopic) }, v.sig] as any,
  });
  // The relay under-estimates HTS facade calls, so a granted swap gets fixed headroom.
  const gas = v.granted ? 1_250_000n : ((await pub.estimateGas({ account, to: vault, data })) * 13n) / 10n;
  const hash = await wallet.sendTransaction({ to: vault, data, gas });
  const rc = await pub.waitForTransactionReceipt({ hash });
  for (const log of rc.logs) {
    try {
      const ev = decodeEventLog({ abi: naysayerVaultAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "Decision") {
        const a = ev.args as any;
        console.log(`[vault] Decision allowed=${a.allowed} reason=${reasonName(a.reason)} hcsSeq=${a.hcsSeq} in=${a.amountIn} out=${a.amountOut}`);
      }
    } catch {}
  }
  console.log(`[vault] tx ${rc.status} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
}

async function main() {
  const payer = { accountId: need("TREASURY_AGENT_ACCOUNT_ID"), privateKey: key };
  const ens = arg("ens") ?? process.env.NAYSAYER_ENS;
  const api = arg("api") ?? process.env.NAYSAYER_API ?? "http://localhost:8787";
  const ns = ens ? await Naysayer.fromEns(ens, { payer }) : await Naysayer.connect(api, { payer });
  console.log(`treasury agent ${payer.accountId} · vault ${dep.vault.id} · guard ${ns.resolvedFrom} ($${ns.card.price.usd}/verdict)`);
  if (argv[0] === "loop") {
    const everyMin = Number(arg("every") ?? 10);
    for (;;) {
      await cycle(ns).catch((e) => console.error("cycle failed:", e.message));
      await new Promise((r) => setTimeout(r, everyMin * 60_000));
    }
  } else await cycle(ns);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
