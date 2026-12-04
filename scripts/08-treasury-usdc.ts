/**
 * Moves Circle test USDC (0.0.429274) from the customer agent to the treasury agent so the treasury can pay
 * Naysayer for its own verdicts. Both are our own testnet accounts. Usage: tsx 08-treasury-usdc.ts [usdc=5]
 */
import { AccountId, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import { HEDERA_TESTNET } from "@naysayer/core";
import { need, sdkClient } from "./lib/env.js";

const amt = Math.round(Number(process.argv[2] ?? 5) * 1e6);
const client = sdkClient("CUSTOMER_AGENT");
const token = TokenId.fromString(HEDERA_TESTNET.tokens.USDC_CIRCLE.id);
const tx = await new TransferTransaction()
  .addTokenTransfer(token, AccountId.fromString(need("CUSTOMER_AGENT_ACCOUNT_ID")), -amt)
  .addTokenTransfer(token, AccountId.fromString(need("TREASURY_AGENT_ACCOUNT_ID")), amt)
  .execute(client);
console.log(`${amt / 1e6} USDC customer -> treasury: ${(await tx.getReceipt(client)).status} tx ${tx.transactionId}`);
client.close();
