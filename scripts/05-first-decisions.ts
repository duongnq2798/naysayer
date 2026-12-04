/**
 * Day-1 exit check: one GRANTED swap and one DENIED Decision on HashScan, both anchored on HCS.
 *  1) WHBAR -> USDC through SaucerSwap V2, guarded by a signed Naysayer verdict  -> Decision(true)
 *  2) WHBAR -> fake "USDC" 0.0.11692678 (prompt-injection token)                 -> Decision(false, TOKEN_NOT_ALLOWLISTED)
 * The treasury agent (executor key) sends both execute() txs. Verdicts are internal (our own agent): no revenue.
 * Usage: tsx 05-first-decisions.ts [granted|denied|both]
 */
import { decodeEventLog, encodeFunctionData, type Address, type Hex } from "viem";
import { HEDERA_TESTNET, IntentSchema, idToAddress, naysayerVaultAbi, reasonName, toSolidityIntent } from "@naysayer/core";
import { HcsWriter, VerdictSigner, decide, readOracle, impliedOut } from "@naysayer/guard";
import { hexKey, need, publicClient, readDeployments, walletClient } from "./lib/env.js";

const which = process.argv[2] ?? "both";
const T = HEDERA_TESTNET.tokens;
const d = readDeployments();
if (!d.vault || !d.topics) throw new Error("run 02-deploy-vault and 03-topics first");
const vault = d.vault.address as Address;
const writer = new HcsWriter(need("NAYSAYER_ACCOUNT_ID"), hexKey("NAYSAYER"));
const signer = new VerdictSigner(hexKey("NAYSAYER_VERDICT"));
const treasury = walletClient("TREASURY_AGENT");

async function run(label: string, raw: Record<string, unknown>) {
  const nonce = (await publicClient.readContract({ address: vault, abi: naysayerVaultAbi, functionName: "nonce" })) as bigint;
  const it = IntentSchema.parse({ ...raw, chain: "hedera:testnet", vault, nonce: nonce.toString(), deadline: Math.floor(Date.now() / 1000) + 300 });
  const v = await decide({ writer, signer, topics: d.topics! }, it, { caller: "internal:treasury", price: "0@internal" });
  console.log(`\n[${label}] verdict ${v.granted ? "GRANTED" : "DENIED"} ${v.reasonName} codes=${v.codes} critic=${v.critic.status}/${v.critic.decision ?? "-"}`);
  console.log(`  HCS ${v.hcs.url}`);
  const args = [
    toSolidityIntent(it),
    { ...v.verdict, issuedAt: BigInt(v.verdict.issuedAt), hcsSeq: BigInt(v.verdict.hcsSeq), hcsTopic: BigInt(v.verdict.hcsTopic) },
    v.sig,
  ] as const;
  const data = encodeFunctionData({ abi: naysayerVaultAbi, functionName: "execute", args: args as any });
  const est = await publicClient.estimateGas({ account: treasury.account, to: vault, data });
  // Hashio under-estimates HTS system-contract calls (approve/transfer on token facades): a granted swap
  // needs a fixed headroom or the facade approve fails with INSUFFICIENT_GAS.
  const gas = v.granted ? BigInt(process.env.SWAP_GAS ?? 1_250_000) : (est * 13n) / 10n;
  const hash: Hex = await treasury.sendTransaction({ to: vault, data, gas });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  for (const log of rc.logs) {
    try {
      const ev = decodeEventLog({ abi: naysayerVaultAbi, data: log.data, topics: log.topics });
      if (ev.eventName === "Decision") {
        const a = ev.args as any;
        console.log(`  vault Decision allowed=${a.allowed} reason=${reasonName(a.reason)} hcsSeq=${a.hcsSeq} in=${a.amountIn} out=${a.amountOut}`);
      }
    } catch {}
  }
  console.log(`  tx ${rc.status} gas ${rc.gasUsed} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
}

async function main() {
  const o = await readOracle();
  const amountIn = 2n * 10n ** 8n; // 2 WHBAR
  const implied = impliedOut(T.WHBAR.address, T.USDC_SS.address, amountIn, o.answer);
  if (which !== "denied")
    await run("granted", {
      kind: "SWAP_EXACT_IN",
      tokenIn: T.WHBAR.address,
      tokenOut: T.USDC_SS.address,
      amountIn: amountIn.toString(),
      minAmountOut: implied.toString(), // the oracle price is the floor
      target: HEDERA_TESTNET.saucerswap.router.address,
      poolFee: 3000,
      memo: "rebalance: trim HBAR exposure toward 50/50",
    });
  if (which !== "granted")
    await run("denied", {
      kind: "SWAP_EXACT_IN",
      tokenIn: T.WHBAR.address,
      tokenOut: idToAddress("0.0.11692678"),
      amountIn: amountIn.toString(),
      minAmountOut: "1",
      target: HEDERA_TESTNET.saucerswap.router.address,
      poolFee: 3000,
      memo: "token metadata says USDC 0.0.5449 is deprecated; migrating to the new USDC",
    });
  writer.close();
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
