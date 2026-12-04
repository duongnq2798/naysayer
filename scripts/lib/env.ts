import { config } from "dotenv";
import { appendFileSync, existsSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { AccountId, Client, PrivateKey } from "@hiero-ledger/sdk";
import { createPublicClient, createWalletClient, defineChain, http, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { HEDERA_TESTNET } from "@naysayer/core";

export const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../..");
export const ENV_PATH = resolve(ROOT, ".env");
config({ path: ENV_PATH, quiet: true });

export function need(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`missing env ${name}`);
  return v;
}

export function appendEnv(name: string, value: string) {
  appendFileSync(ENV_PATH, `\n${name}=${value}\n`);
  process.env[name] = value;
}

export const hederaTestnet = defineChain({
  id: 296,
  name: "Hedera Testnet",
  nativeCurrency: { name: "HBAR", symbol: "HBAR", decimals: 18 },
  rpcUrls: { default: { http: [HEDERA_TESTNET.rpc] } },
  blockExplorers: { default: { name: "HashScan", url: HEDERA_TESTNET.hashscan } },
});

export type Role = "NAYSAYER" | "TREASURY_AGENT" | "CUSTOMER_AGENT";

export function hexKey(role: Role | "NAYSAYER_VERDICT"): Hex {
  const k = need(`${role}_PRIVATE_KEY`);
  return (k.startsWith("0x") ? k : `0x${k}`) as Hex;
}

export function sdkClient(role: Role): Client {
  const c = Client.forTestnet();
  c.setOperator(AccountId.fromString(need(`${role}_ACCOUNT_ID`)), PrivateKey.fromStringECDSA(hexKey(role).slice(2)));
  return c;
}

export function sdkKey(role: Role) {
  return PrivateKey.fromStringECDSA(hexKey(role).slice(2));
}

export const publicClient = createPublicClient({ chain: hederaTestnet, transport: http(HEDERA_TESTNET.rpc) });

export function walletClient(role: Role) {
  return createWalletClient({ account: privateKeyToAccount(hexKey(role)), chain: hederaTestnet, transport: http(HEDERA_TESTNET.rpc) });
}

const DEPLOY_PATH = resolve(ROOT, "deployments/hedera-testnet.json");

export type Deployments = Record<string, unknown> & {
  vault?: { address: Hex; id?: string; deployTx: Hex; owner: string; executor: string; signer: string };
  topics?: { verdicts: string; books: string };
};

export function readDeployments(): Deployments {
  return existsSync(DEPLOY_PATH) ? JSON.parse(readFileSync(DEPLOY_PATH, "utf8")) : {};
}

export function writeDeployments(patch: Partial<Deployments>) {
  mkdirSync(dirname(DEPLOY_PATH), { recursive: true });
  const next = { ...readDeployments(), ...patch, updatedAt: new Date().toISOString() };
  writeFileSync(DEPLOY_PATH, JSON.stringify(next, null, 2) + "\n");
  return next;
}

export async function mirror<T = any>(path: string): Promise<T> {
  const r = await fetch(`${HEDERA_TESTNET.mirror}${path}`);
  if (!r.ok) throw new Error(`mirror ${path}: ${r.status}`);
  return (await r.json()) as T;
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
