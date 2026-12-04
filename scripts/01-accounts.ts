/**
 * Day-1 account setup (idempotent):
 *  - create Naysayer's dedicated verdict-signing key (not the payment key) if missing
 *  - move HBAR from the Naysayer ops account to the treasury and customer agents (SDK transfer, ~$0.0001 fee)
 *  - associate tokens: treasury (WHBAR, SaucerSwap USDC, Circle USDC), customer + naysayer (Circle USDC, the x402 asset)
 * The treasury's and customer's first signed tx completes their hollow accounts.
 */
import { AccountId, Hbar, TokenAssociateTransaction, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import { generatePrivateKey, privateKeyToAccount } from "viem/accounts";
import { HEDERA_TESTNET } from "@naysayer/core";
import { appendEnv, mirror, need, sdkClient, sdkKey, type Role } from "./lib/env.js";

const T = HEDERA_TESTNET.tokens;

async function balances(id: string) {
  const a = await mirror<any>(`/api/v1/accounts/${id}`);
  return { hbar: a.balance.balance / 1e8, tokens: a.balance.tokens.map((t: any) => t.token_id) as string[], key: a.key?._type };
}

async function topUp(to: Role, targetHbar: number) {
  const id = need(`${to}_ACCOUNT_ID`);
  const b = await balances(id);
  if (b.hbar >= targetHbar) return console.log(`${to} ${id}: ${b.hbar} HBAR (ok)`);
  const amt = Math.ceil(targetHbar - b.hbar);
  const client = sdkClient("NAYSAYER");
  const tx = await new TransferTransaction()
    .addHbarTransfer(AccountId.fromString(need("NAYSAYER_ACCOUNT_ID")), new Hbar(-amt))
    .addHbarTransfer(AccountId.fromString(id), new Hbar(amt))
    .execute(client);
  const rc = await tx.getReceipt(client);
  console.log(`${to} ${id}: +${amt} HBAR -> ${rc.status} tx ${tx.transactionId}`);
  client.close();
}

async function associate(role: Role, tokenIds: string[]) {
  const id = need(`${role}_ACCOUNT_ID`);
  const have = (await balances(id)).tokens;
  const missing = tokenIds.filter((t) => !have.includes(t));
  if (missing.length === 0) return console.log(`${role}: already associated with ${tokenIds.join(", ")}`);
  const client = sdkClient(role);
  const tx = await new TokenAssociateTransaction()
    .setAccountId(AccountId.fromString(id))
    .setTokenIds(missing.map((t) => TokenId.fromString(t)))
    .freezeWith(client)
    .sign(sdkKey(role));
  const res = await tx.execute(client);
  const rc = await res.getReceipt(client);
  console.log(`${role}: associate ${missing.join(", ")} -> ${rc.status} tx ${res.transactionId}`);
  client.close();
}

async function main() {
  if (!process.env.NAYSAYER_VERDICT_PRIVATE_KEY) {
    const pk = generatePrivateKey();
    appendEnv("NAYSAYER_VERDICT_PRIVATE_KEY", pk);
    appendEnv("NAYSAYER_VERDICT_ADDRESS", privateKeyToAccount(pk).address);
    console.log("verdict signer created:", privateKeyToAccount(pk).address);
  } else {
    console.log("verdict signer:", need("NAYSAYER_VERDICT_ADDRESS"));
  }

  await topUp("TREASURY_AGENT", 25);
  await topUp("CUSTOMER_AGENT", 10);

  await associate("TREASURY_AGENT", [T.WHBAR.id, T.USDC_SS.id, T.USDC_CIRCLE.id]);
  await associate("CUSTOMER_AGENT", [T.USDC_CIRCLE.id]);
  await associate("NAYSAYER", [T.USDC_CIRCLE.id]);

  for (const r of ["NAYSAYER", "TREASURY_AGENT", "CUSTOMER_AGENT"] as Role[]) {
    console.log(r, need(`${r}_ACCOUNT_ID`), await balances(need(`${r}_ACCOUNT_ID`)));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
