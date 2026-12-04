/**
 * Deploy and configure NaysayerVault on Hedera testnet (idempotent: skips the deploy if deployments has a vault).
 * Owner = Naysayer ops account (the deployer). Executor = treasury agent. Verdict signer = dedicated verdict key.
 * Run `forge build` in contracts/ first.
 */
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { type Abi, type Address, type Hex, encodeFunctionData } from "viem";
import { HEDERA_TESTNET } from "@naysayer/core";
import { ROOT, mirror, need, publicClient, readDeployments, walletClient, writeDeployments, sleep } from "./lib/env.js";

const T = HEDERA_TESTNET.tokens;
const artifact = JSON.parse(readFileSync(resolve(ROOT, "contracts/out/NaysayerVault.sol/NaysayerVault.json"), "utf8"));
const abi = artifact.abi as Abi;
const bytecode = artifact.bytecode.object as Hex;

const owner = walletClient("NAYSAYER");

async function send(vault: Address, functionName: string, args: unknown[], label: string) {
  const data = encodeFunctionData({ abi, functionName, args });
  const est = await publicClient.estimateGas({ account: owner.account, to: vault, data });
  const gas = (est * 12n) / 10n; // Hedera charges >= 80% of the limit: keep it tight
  const hash = await owner.sendTransaction({ to: vault, data, gas });
  const rc = await publicClient.waitForTransactionReceipt({ hash });
  console.log(`${label}: ${rc.status} gas ${rc.gasUsed}/${gas} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
  if (rc.status !== "success") throw new Error(`${label} failed`);
  return hash;
}

async function main() {
  const d = readDeployments();
  let vault = d.vault?.address as Address | undefined;
  if (!vault) {
    const est = await publicClient.estimateGas({
      account: owner.account,
      data: (bytecode + owner.account.address.slice(2).toLowerCase().padStart(64, "0")) as Hex,
    });
    const hash = await owner.deployContract({ abi, bytecode, args: [owner.account.address], gas: (est * 12n) / 10n });
    const rc = await publicClient.waitForTransactionReceipt({ hash });
    if (!rc.contractAddress || rc.status !== "success") throw new Error("deploy failed");
    vault = rc.contractAddress;
    await sleep(4000);
    const info = await mirror<any>(`/api/v1/contracts/${vault}`);
    writeDeployments({
      vault: {
        address: vault,
        id: info.contract_id,
        deployTx: hash,
        owner: owner.account.address,
        executor: need("TREASURY_AGENT_EVM_ADDRESS"),
        signer: need("NAYSAYER_VERDICT_ADDRESS"),
      },
    });
    console.log(`vault deployed ${vault} (${info.contract_id}) gas ${rc.gasUsed} tx ${hash}`);
  } else {
    console.log("vault exists:", vault);
  }

  const params = {
    executor: need("TREASURY_AGENT_EVM_ADDRESS") as Address,
    naysayerSigner: need("NAYSAYER_VERDICT_ADDRESS") as Address,
    baseToken: T.WHBAR.address,
    quoteToken: T.USDC_SS.address,
    baseDecimals: T.WHBAR.decimals,
    quoteDecimals: T.USDC_SS.decimals,
    oracle: HEDERA_TESTNET.chainlink.HBAR_USD,
    maxOracleAge: 3600,
    maxSlippageBps: 100,
    cooldown: 30,
    maxVerdictAge: 300,
    requireVerdict: true,
  };
  await send(vault, "setParams", [params], "setParams");
  // Caps: WHBAR 5/trade, 25/day; USDC 10/trade, 50/day.
  await send(vault, "setToken", [T.WHBAR.address, true, 5n * 10n ** 8n, 25n * 10n ** 8n], "setToken WHBAR");
  await send(vault, "setToken", [T.USDC_SS.address, true, 10n * 10n ** 6n, 50n * 10n ** 6n], "setToken USDC");
  await send(vault, "setTarget", [HEDERA_TESTNET.saucerswap.router.address, true], "setTarget router");

  const vaultId = readDeployments().vault!.id!;
  const assoc = await mirror<any>(`/api/v1/accounts/${vaultId}/tokens`).catch(() => ({ tokens: [] }));
  const have = new Set<string>(assoc.tokens.map((t: any) => t.token_id));
  for (const t of [T.WHBAR, T.USDC_SS]) {
    if (have.has(t.id)) console.log(`vault already associated with ${t.id}`);
    else await send(vault, "associate", [t.address], `associate ${t.id}`);
  }
  await sleep(5000);
  const after = await mirror<any>(`/api/v1/accounts/${vaultId}/tokens`);
  console.log("vault tokens (mirror):", after.tokens.map((t: any) => `${t.token_id}=${t.balance}`).join(", "));
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
