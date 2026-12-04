/**
 * Housekeeping after the bond claim: (a) the treasury returns WHBAR to the vault, (b) Naysayer records the bond
 * payout on its public books. Usage: tsx 15-deposit-and-book.ts <whbar> <hcsSeq> <claimTxHash>
 */
import { AccountId, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import { HEDERA_TESTNET } from "@naysayer/core";
import { HcsWriter } from "@naysayer/guard";
import { hexKey, need, readDeployments, sdkClient } from "./lib/env.js";

const [whbar, seq, claimTx] = [Number(process.argv[2] ?? 0), process.argv[3], process.argv[4]];
const d = readDeployments() as any;
if (whbar > 0) {
  const c = sdkClient("TREASURY_AGENT");
  const amt = Math.round(whbar * 1e8);
  const tx = await new TransferTransaction()
    .addTokenTransfer(TokenId.fromString(HEDERA_TESTNET.tokens.WHBAR.id), AccountId.fromString(need("TREASURY_AGENT_ACCOUNT_ID")), -amt)
    .addTokenTransfer(TokenId.fromString(HEDERA_TESTNET.tokens.WHBAR.id), AccountId.fromString(d.vault.id), amt)
    .execute(c);
  console.log(`treasury -> vault ${whbar} WHBAR: ${(await tx.getReceipt(c)).status} tx ${tx.transactionId}`);
  c.close();
}
if (seq && claimTx) {
  const w = new HcsWriter(need("NAYSAYER_ACCOUNT_ID"), hexKey("NAYSAYER"));
  const r = await w.submit(d.topics.books, { v: 1, t: "cost", amt: d.bond.payout, asset: HEDERA_TESTNET.tokens.USDC_CIRCLE.id, to: need("TREASURY_AGENT_ACCOUNT_ID"), what: "bond payout: granted ruling could not be executed", tx: claimTx, ref: `verdict:${seq}` });
  console.log(`books: bond payout recorded, seq ${r.seq}`);
  w.close();
}
process.exit(0);
