/**
 * Claims the confirmed Signet L1 deposit into the Tachi ledger (a DEPOSIT TachiTx), so we have VTXOs to pay gas.
 * Deposits are not idempotent: the signed bytes are cached in deployments/ and re-sent as-is on retry.
 * Usage: tsx 10-tachi-claim.ts <txid> <vout>
 */
import { buildTachiTxDeposit, signTachiTx, encodeTachiTx, broadcastTachiTx, tachiTxHash, waitForTachiTxCommit } from "@tachibtc/taurus-vault-core";
import { TACHI_URL, address, client, pubKey, taprootSigner } from "./lib/tachi.js";

const [txid, vout] = [process.argv[2], Number(process.argv[3])];
if (!txid) throw new Error("usage: 10-tachi-claim.ts <txid> <vout>");
const st: any = await (await fetch(`${TACHI_URL}/tachi_depositStatus?txid=${txid}&vout=${vout}`)).json();
console.log("deposit status:", st.status, "claimed:", st.claimed, "amount:", st.amount_sat);
const have: any = await client.getAddress(address);
// The daemon keeps reporting "claimable" after a claim, so never claim again once we hold a balance.
if (st.status !== "claimable" || Number(have.balance_sat ?? 0) > 0) {
  console.log("balance:", await client.getAddress(address));
  process.exit(0);
}
// The daemon requires fee >= min_fee_sat (1 sat on Signet); the fee comes out of the deposited amount.
const fee = BigInt(process.env.TACHI_FEE ?? 10);
const tx = buildTachiTxDeposit({ userXOnly: Buffer.from(pubKey, "hex"), amountSats: BigInt(st.amount_sat) - fee, nonce: 0n, feeSats: fee });
const signed = await signTachiTx(tx, taprootSigner as any);
console.log("deposit tx bytes:", encodeTachiTx(signed).length, "hash:", tachiTxHash(signed).toString("hex"));
const res = await broadcastTachiTx(signed, { url: `${TACHI_URL}/tachi_txBroadcastSync`, timeoutMs: 30_000 });
console.log("broadcast:", res);
const done = await waitForTachiTxCommit(tachiTxHash(signed).toString("hex"), { baseUrl: TACHI_URL } as any).catch((e) => `wait failed: ${(e as Error).message}`);
console.log("commit:", done);
console.log("balance:", await client.getAddress(address));
