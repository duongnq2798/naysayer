/**
 * Vault v2 + NaysayerBond on Hedera testnet (re-runnable; each step is skipped once recorded in deployments/).
 *  1. deploy NaysayerVault v2 (adds the bond hook), same mandate as v1, associate WHBAR + USDC
 *  2. deploy NaysayerBond (bond asset = Circle USDC 0.0.429274, the asset Naysayer is paid in), associate, cover the vault
 *  3. fund the bond from Naysayer's own fee revenue
 *  4. move the treasury's tokens from vault v1 to vault v2
 * Run `forge build` in contracts/ first.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { AccountId, ContractId, TokenId, TransferTransaction } from "@hiero-ledger/sdk";
import { type Abi, type Address, type Hex, encodeFunctionData, parseAbi } from "viem";
import { HEDERA_TESTNET } from "@naysayer/core";
import { ROOT, mirror, need, publicClient, readDeployments, sdkClient, sleep, walletClient, writeDeployments } from "./lib/env.js";

const T = HEDERA_TESTNET.tokens;
const art = (n: string) => JSON.parse(readFileSync(resolve(ROOT, `contracts/out/${n}.sol/${n}.json`), "utf8"));
const vaultArt = art("NaysayerVault");
const bondArt = art("NaysayerBond");
const owner = walletClient("NAYSAYER");
const PAYOUT = 50_000n; // 0.05 USDC per failed GRANTED ruling: five times the fee
const BOND_FUND = 100_000; // 0.10 USDC from fee revenue

async function send(to: Address, abi: Abi, functionName: string, args: unknown[], label: string, gasOverride?: bigint) {
  const data = encodeFunctionData({ abi, functionName, args });
  const gas = gasOverride ?? ((await publicClient.estimateGas({ account: owner.account, to, data })) * 12n) / 10n;
  const hash = await owner.sendTransaction({ to, data, gas });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`${label}: ${rc.status} gas ${rc.gasUsed} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
  if (rc.status !== "success") throw new Error(`${label} failed`);
  return hash;
}

async function deploy(a: any, args: unknown[], label: string) {
  const hash = await owner.deployContract({ abi: a.abi, bytecode: a.bytecode.object, args });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  if (!rc.contractAddress || rc.status !== "success") throw new Error(`${label} deploy failed`);
  await sleep(5000);
  const info = await mirror<any>(`/api/v1/contracts/${rc.contractAddress}`);
  console.log(`${label}: ${rc.contractAddress} (${info.contract_id}) gas ${rc.gasUsed} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
  return { address: rc.contractAddress as Address, id: info.contract_id as string, deployTx: hash };
}

async function main() {
  let d = readDeployments() as any;

  if (!d.vaultV1) {
    const v2 = await deploy(vaultArt, [owner.account.address], "vault v2");
    const params = {
      executor: need("TREASURY_AGENT_EVM_ADDRESS") as Address,
      naysayerSigner: need("NAYSAYER_VERDICT_ADDRESS") as Address,
      baseToken: T.WHBAR.address,
      quoteToken: T.USDC_SS.address,
      baseDecimals: 8,
      quoteDecimals: 6,
      oracle: HEDERA_TESTNET.chainlink.HBAR_USD,
      maxOracleAge: 3600,
      maxSlippageBps: 100,
      cooldown: 30,
      maxVerdictAge: 300,
      requireVerdict: true,
    };
    await send(v2.address, vaultArt.abi, "setParams", [params], "setParams");
    await send(v2.address, vaultArt.abi, "setToken", [T.WHBAR.address, true, 5n * 10n ** 8n, 25n * 10n ** 8n], "setToken WHBAR");
    await send(v2.address, vaultArt.abi, "setToken", [T.USDC_SS.address, true, 10n * 10n ** 6n, 50n * 10n ** 6n], "setToken USDC");
    await send(v2.address, vaultArt.abi, "setTarget", [HEDERA_TESTNET.saucerswap.router.address, true], "setTarget router");
    await send(v2.address, vaultArt.abi, "associate", [T.WHBAR.address], "associate WHBAR", 1_000_000n);
    await send(v2.address, vaultArt.abi, "associate", [T.USDC_SS.address], "associate USDC", 1_000_000n);
    d = writeDeployments({ vaultV1: d.vault, vault: { ...v2, owner: owner.account.address, executor: params.executor, signer: params.naysayerSigner } } as any);
  }
  const vault = d.vault.address as Address;

  if (!d.bond) {
    const b = await deploy(bondArt, [need("NAYSAYER_VERDICT_ADDRESS"), T.USDC_CIRCLE.address, PAYOUT, 86_400], "bond");
    await send(b.address, bondArt.abi, "associate", [], "bond associate USDC", 1_000_000n);
    await send(b.address, bondArt.abi, "setCovered", [vault, true], "bond covers vault v2");
    await send(vault, vaultArt.abi, "setBondPool", [b.address], "vault.setBondPool");
    d = writeDeployments({ bond: { ...b, token: T.USDC_CIRCLE.id, payout: PAYOUT.toString(), withdrawDelay: 86_400 } } as any);
  }

  if (!d.bond.fundTx) {
    const c = sdkClient("NAYSAYER");
    const tx = await new TransferTransaction()
      .addTokenTransfer(TokenId.fromString(T.USDC_CIRCLE.id), AccountId.fromString(need("NAYSAYER_ACCOUNT_ID")), -BOND_FUND)
      .addTokenTransfer(TokenId.fromString(T.USDC_CIRCLE.id), AccountId.fromString(ContractId.fromString(d.bond.id).toString()), BOND_FUND)
      .execute(c);
    console.log(`fund bond with ${BOND_FUND / 1e6} USDC of fee revenue: ${(await tx.getReceipt(c)).status} tx ${tx.transactionId}`);
    c.close();
    d = writeDeployments({ bond: { ...d.bond, fundTx: tx.transactionId.toString() } } as any);
  }

  if (!d.migrated) {
    const v1 = d.vaultV1.address as Address;
    const erc20 = parseAbi(["function balanceOf(address) view returns (uint256)"]);
    const treasury = need("TREASURY_AGENT_EVM_ADDRESS") as Address;
    const moved: Record<string, string> = {};
    for (const t of [T.WHBAR, T.USDC_SS]) {
      const bal = (await publicClient.readContract({ address: t.address, abi: erc20, functionName: "balanceOf", args: [v1] })) as bigint;
      if (bal > 0n) await send(v1, vaultArt.abi, "withdraw", [t.address, bal, treasury], `v1 withdraw ${t.id}`, 400_000n);
      moved[t.id] = bal.toString();
    }
    await sleep(4000);
    const c = sdkClient("TREASURY_AGENT");
    const tx = new TransferTransaction();
    for (const [id, amt] of Object.entries(moved)) {
      if (amt === "0") continue;
      tx.addTokenTransfer(TokenId.fromString(id), AccountId.fromString(need("TREASURY_AGENT_ACCOUNT_ID")), -Number(amt));
      tx.addTokenTransfer(TokenId.fromString(id), AccountId.fromString(d.vault.id), Number(amt));
    }
    const res = await tx.execute(c);
    console.log(`treasury -> vault v2 ${JSON.stringify(moved)}: ${(await res.getReceipt(c)).status} tx ${res.transactionId}`);
    c.close();
    d = writeDeployments({ migrated: { at: new Date().toISOString(), moved } } as any);
  }

  await sleep(5000);
  for (const [label, id] of [["vault v2", d.vault.id], ["bond", d.bond.id]] as const) {
    const t = await mirror<any>(`/api/v1/accounts/${id}/tokens`);
    console.log(`${label} ${id}:`, t.tokens.map((x: any) => `${x.token_id}=${x.balance}`).join(", "));
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
