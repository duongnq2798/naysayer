/**
 * Owner action: withdraw part of a token from the vault to the treasury agent's own account (the vault owner signs).
 * Used to rebalance the demo treasury so the agent's own decision matters. Usage: tsx 12-vault-withdraw.ts <USDC|WHBAR> <amount>
 */
import { encodeFunctionData } from "viem";
import { HEDERA_TESTNET, naysayerVaultAbi } from "@naysayer/core";
import { need, publicClient, readDeployments, walletClient } from "./lib/env.js";

const sym = (process.argv[2] ?? "USDC").toUpperCase();
const t = sym === "WHBAR" ? HEDERA_TESTNET.tokens.WHBAR : HEDERA_TESTNET.tokens.USDC_SS;
const amount = BigInt(Math.round(Number(process.argv[3] ?? 0) * 10 ** t.decimals));
if (amount <= 0n) throw new Error("usage: 12-vault-withdraw.ts <USDC|WHBAR> <amount>");
const vault = readDeployments().vault!.address;
const owner = walletClient("NAYSAYER");
// Recipient: the treasury agent account (it is associated with both tokens; the ops account is not).
const to = need("TREASURY_AGENT_EVM_ADDRESS") as `0x${string}`;
const data = encodeFunctionData({ abi: naysayerVaultAbi, functionName: "withdraw", args: [t.address, amount, to] });
const hash = await owner.sendTransaction({ to: vault, data, gas: 400_000n });
const rc = await publicClient.waitForTransactionReceipt({ hash });
console.log(`withdraw ${process.argv[3]} ${sym} from the vault: ${rc.status} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
