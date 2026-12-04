/**
 * Exercises the bond for real. Naysayer does not (yet) check that the vault can afford the trade it rules on.
 * We ask for a ruling on a swap that passes every check but is larger than the vault's balance: Naysayer says
 * GRANTED, the swap fails on chain, and the vault claims the bond for the executor.
 * Usage: tsx 14-bond-claim.ts <amountWhbar>   (run after draining the vault below that amount)
 */
import { decodeEventLog, encodeFunctionData, parseAbi, type Address, type Hex } from "viem";
import { HEDERA_TESTNET, IntentSchema, naysayerVaultAbi, reasonName, toSolidityIntent } from "@naysayer/core";
import { impliedOut, readOracle } from "@naysayer/guard";
import { Naysayer } from "naysayer";
import { hexKey, need, publicClient, readDeployments, walletClient } from "./lib/env.js";

const T = HEDERA_TESTNET.tokens;
const d = readDeployments() as any;
const vault = d.vault.address as Address;
const treasury = walletClient("TREASURY_AGENT");
const amountIn = BigInt(Math.round(Number(process.argv[2] ?? 2) * 1e8));
const bondEvents = parseAbi(["event BondPaid(bytes32 indexed intentHash, uint64 indexed hcsSeq, address indexed to, uint256 amount)"]);

const ns = await Naysayer.fromEns("naysayer.eth", { payer: { accountId: need("TREASURY_AGENT_ACCOUNT_ID"), privateKey: hexKey("TREASURY_AGENT") } });
const o = await readOracle();
const nonce = (await publicClient.readContract({ address: vault, abi: naysayerVaultAbi, functionName: "nonce" })) as bigint;
const input = {
  chain: "hedera:testnet" as const, vault, kind: "SWAP_EXACT_IN" as const, tokenIn: T.WHBAR.address, tokenOut: T.USDC_SS.address,
  amountIn: amountIn.toString(), minAmountOut: impliedOut(T.WHBAR.address, T.USDC_SS.address, amountIn, o.answer).toString(),
  target: HEDERA_TESTNET.saucerswap.router.address, poolFee: 3000, nonce: nonce.toString(), deadline: Math.floor(Date.now() / 1000) + 300,
  memo: "sell WHBAR toward the target weight",
};
const v = await ns.check(input);
console.log(`ruling: ${v.granted ? "GRANTED" : "DENIED"} ${v.reasonName} · ${v.hcs.url} · paid ${v.payment?.transaction}`);
if (!v.granted) process.exit(0);
const data = encodeFunctionData({
  abi: naysayerVaultAbi, functionName: "execute",
  args: [toSolidityIntent(IntentSchema.parse(input)), { ...v.verdict, issuedAt: BigInt(v.verdict.issuedAt), hcsSeq: BigInt(v.verdict.hcsSeq), hcsTopic: BigInt(v.verdict.hcsTopic) }, v.sig] as any,
});
const hash: Hex = await treasury.sendTransaction({ to: vault, data, gas: BigInt(process.env.CLAIM_GAS ?? 3_500_000) });
const rc = await publicClient.waitForTransactionReceipt({ hash });
for (const log of rc.logs) {
  try {
    const ev = decodeEventLog({ abi: naysayerVaultAbi, data: log.data, topics: log.topics });
    if (ev.eventName === "Decision") console.log(`vault Decision allowed=${(ev.args as any).allowed} reason=${reasonName((ev.args as any).reason)} hcsSeq=${(ev.args as any).hcsSeq}`);
  } catch {}
  try {
    const ev = decodeEventLog({ abi: bondEvents, data: log.data, topics: log.topics });
    console.log(`BOND PAID ${Number((ev.args as any).amount) / 1e6} USDC to ${(ev.args as any).to} for ruling ${(ev.args as any).hcsSeq}`);
  } catch {}
}
console.log(`tx ${rc.status} gas ${rc.gasUsed} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
process.exit(0);
