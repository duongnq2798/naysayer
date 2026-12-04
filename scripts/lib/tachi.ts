/** Tachi Signet helpers: key, signer, VTXO selection and EVM deploy/call over the `tachi_*` routes (no eth_* JSON-RPC there). */
import { schnorr } from "@noble/curves/secp256k1.js";
import {
  TachiClient,
  buildCallTx,
  buildDeployTx,
  evmAddressFromPubKey,
  evmTxHash,
  maxGasFeeSats,
  signEVMTx,
} from "@tachibtc/tachi-sdk-ts";
import type { Hex } from "viem";
import { need, sleep } from "./env.js";

export const TACHI_URL = process.env.TACHI_RPC_URL ?? "https://rpc-signet.tachibtc.com";
export const TACHI_EXPLORER = "https://signet.tachibtcscan.com";
export const client = new TachiClient({ baseUrl: TACHI_URL });

const priv = Buffer.from(need("TACHI_PRIVATE_KEY").replace(/^0x/, ""), "hex");
export const pubKey = Buffer.from(schnorr.getPublicKey(priv)).toString("hex"); // x-only
export const evmAddress = evmAddressFromPubKey(pubKey) as Hex; // msg.sender on SatVM
export const address = need("TACHI_SIGNET_ADDRESS");
const signer = (sigHash: Uint8Array) => schnorr.sign(sigHash, priv);

/** bitcoinjs-style signer for TachiTx envelopes (deposit claim). */
export const taprootSigner = {
  publicKey: Buffer.concat([Buffer.from([0x02]), Buffer.from(pubKey, "hex")]),
  sign: () => {
    throw new Error("ECDSA not used");
  },
  signSchnorr: (hash: Buffer) => Buffer.from(schnorr.sign(hash, priv)),
};

type Vtxo = { id: string; amount: bigint };

async function spendable(): Promise<Vtxo[]> {
  const r: any = await client.getAddressVtxos(address);
  return (r.vtxos ?? [])
    .filter((v: any) => !v.spent && !v.locked)
    .map((v: any) => ({ id: v.id ?? v.vtxo_id ?? v.vtxoId, amount: BigInt(v.amount ?? v.amount_sat ?? v.value ?? 0) }))
    .sort((a: Vtxo, b: Vtxo) => (a.amount > b.amount ? -1 : 1));
}

async function waitReceipt(hash: string, tries = 40): Promise<any> {
  for (let i = 0; i < tries; i++) {
    try {
      const r: any = await client.getEvmReceipt(hash);
      if (r && r.status !== undefined) return r;
    } catch {
      /* not in a block yet */
    }
    await sleep(3000);
  }
  throw new Error(`no receipt for ${hash}`);
}

/** Sends a deploy (no `to`) or a call. Gas is paid in sats from our largest VTXO; the rest comes back as change + refund. */
export async function sendEvm(opts: { to?: Hex; data: Hex; label: string; gasLimit?: bigint }) {
  const sim: any = await client.evmCall({ from: evmAddress, to: opts.to, data: opts.data } as any);
  if (sim.error) console.log(`  (simulation: ${String(sim.error).slice(0, 120)})`);
  const gasLimit = opts.gasLimit ?? BigInt(Math.min(1_000_000, Math.ceil(Number(sim.gas_used ?? 300_000) * 1.3) + 20_000));
  const [v] = await spendable();
  if (!v) throw new Error("no spendable VTXO: claim the deposit first");
  const nonce = await client.getEvmNonce(pubKey);
  const gasPrice = 1n;
  const base = { inputs: [v.id], pubKey, nonce, gasLimit, gasPrice } as any;
  const probe = opts.to ? buildCallTx({ ...base, outputs: [], to: opts.to, data: opts.data }) : buildDeployTx({ ...base, outputs: [], initCode: opts.data });
  const change = v.amount - maxGasFeeSats(probe);
  if (change <= 0n) throw new Error("VTXO too small for gas");
  const outputs = [{ owner: pubKey, amount: change }];
  const tx = opts.to ? buildCallTx({ ...base, outputs, to: opts.to, data: opts.data }) : buildDeployTx({ ...base, outputs, initCode: opts.data });
  const signed = await signEVMTx(tx, signer);
  const hash = await evmTxHash(signed);
  const res: any = await client.sendEvmTx(signed);
  if (res?.code) throw new Error(`${opts.label}: broadcast rejected (code ${res.code}) ${res.log ?? ""}`);
  const rc = await waitReceipt(hash);
  console.log(`${opts.label}: status ${rc.status} gas ${rc.gas_used}/${gasLimit} ${TACHI_EXPLORER}/tx/${hash}${rc.error ? ` error=${rc.error}` : ""}`);
  return { hash, receipt: rc };
}

export async function read(to: Hex, data: Hex): Promise<Hex> {
  const r: any = await client.evmCall({ from: evmAddress, to, data } as any);
  if (r.error) throw new Error(`evmCall: ${r.error}`);
  const out = String(r.return_data ?? r.returnData ?? "");
  return (out.startsWith("0x") ? out : `0x${out}`) as Hex;
}
