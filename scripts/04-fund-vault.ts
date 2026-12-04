/**
 * Treasury agent wraps HBAR into WHBAR (HTS 0.0.15058) and deposits it into the vault.
 * Usage: tsx 04-fund-vault.ts [hbar=10]
 */
import { AccountId, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import { parseAbi } from "viem";
import { HEDERA_TESTNET } from "@naysayer/core";
import { mirror, need, publicClient, readDeployments, sdkClient, walletClient, sleep } from "./lib/env.js";

const hbar = Number(process.argv[2] ?? 10);
const T = HEDERA_TESTNET.tokens;

async function main() {
  const vault = readDeployments().vault;
  if (!vault?.id) throw new Error("deploy the vault first (02-deploy-vault.ts)");
  const treasury = walletClient("TREASURY_AGENT");

  const data = "0xd0e30db0"; // deposit()
  const value = BigInt(Math.round(hbar * 1e8)) * 10n ** 10n; // tinybar -> weibar (18 dp on the JSON-RPC relay)
  const est = await publicClient.estimateGas({ account: treasury.account, to: HEDERA_TESTNET.whbarContract.address, data, value });
  const hash = await treasury.sendTransaction({ to: HEDERA_TESTNET.whbarContract.address, data, value, gas: (est * 13n) / 10n });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`wrap ${hbar} HBAR -> WHBAR: ${rc.status} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
  await sleep(4000);

  const client = sdkClient("TREASURY_AGENT");
  const amt = Math.round(hbar * 1e8);
  const tx = await new TransferTransaction()
    .addTokenTransfer(TokenId.fromString(T.WHBAR.id), AccountId.fromString(need("TREASURY_AGENT_ACCOUNT_ID")), -amt)
    .addTokenTransfer(TokenId.fromString(T.WHBAR.id), AccountId.fromString(vault.id), amt)
    .execute(client);
  const trc = await tx.getReceipt(client);
  console.log(`deposit ${hbar} WHBAR into vault ${vault.id}: ${trc.status} tx ${tx.transactionId}`);
  client.close();
  await sleep(4000);
  const toks = await mirror<any>(`/api/v1/accounts/${vault.id}/tokens`);
  console.log("vault tokens:", toks.tokens.map((t: any) => `${t.token_id}=${t.balance}`).join(", "));
  void parseAbi;
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
