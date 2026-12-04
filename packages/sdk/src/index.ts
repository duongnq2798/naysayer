/**
 * naysayer: ask before your agent trades.
 *
 *   const ns = await Naysayer.connect("https://<api>", { payer: { accountId: "0.0.x", privateKey: "0x…" } });
 *   const v = await ns.check({ kind: "SWAP_EXACT_IN", tokenIn, tokenOut, amountIn, minAmountOut, target });
 *   if (!v.granted) return;   // v.reasonName, v.explanation, v.hcs.url (HashScan), v.payment.transaction
 *
 * Each check costs $0.01 USDC (0.0.429274) on hedera:testnet, paid over x402. The verdict is written to
 * Hedera Consensus Service before the payment settles, and is EIP-712 signed for on-chain enforcement.
 */
import { x402Client } from "@x402/core/client";
import { wrapFetchWithPayment, decodePaymentResponseHeader } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { createPublicClient, http, recoverTypedDataAddress, type Address, type Hex } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";
import { IntentSchema, verdictDomain, verdictTypes, type IntentInput } from "@naysayer/core";

/** ENSv2 Universal Resolver on Sepolia. */
export const ENS_UNIVERSAL_RESOLVER_SEPOLIA = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe" as const;

export type Payer = { accountId: string; privateKey: string; keyType?: "ecdsa" | "ed25519" };

export type AgentCard = {
  name: string;
  endpoint: string;
  price: { amount: string; asset: string; network: string; usd: string };
  payTo: string;
  verdictSigner: Address;
  topics: { verdicts: string; books: string };
  ens?: string | null;
};

export type CheckInput = Omit<IntentInput, "deadline"> & { deadline?: number };

export type VerdictResponse = {
  id: string;
  granted: boolean;
  reason: number;
  reasonName: string;
  explanation: string;
  codes: number[];
  checks: { code: number; name: string; ok: boolean; detail: string }[];
  critic: { status: string; model: string; decision?: string; code?: string; rationale?: string };
  intentHash: Hex;
  verdict: { intentHash: Hex; granted: boolean; reason: number; issuedAt: string; hcsSeq: string; hcsTopic: string };
  sig: Hex;
  signer: Address;
  hcs: { topic: string; seq: number; txId: string; url: string };
  payer: string;
  price: string;
  /** x402 settlement receipt (null if the server returned none). */
  payment: { success: boolean; transaction: string; network: string; payer?: string } | null;
  /** true if the EIP-712 signature recovers to the signer published in the agent card. */
  signatureValid: boolean;
};

export class NaysayerError extends Error {
  constructor(message: string, public status: number, public body?: unknown) {
    super(message);
  }
}

function toKey(p: Payer) {
  const k = p.privateKey.replace(/^0x/, "");
  if (p.keyType === "ed25519") return PrivateKey.fromStringED25519(k);
  if (p.keyType === "ecdsa" || /^[0-9a-fA-F]{64}$/.test(k)) return PrivateKey.fromStringECDSA(k);
  return PrivateKey.fromStringDer(k);
}

export class Naysayer {
  private pay: typeof fetch;

  private constructor(public readonly card: AgentCard, payer: Payer, public readonly resolvedFrom: string) {
    const signer = createClientHederaSigner(payer.accountId, toKey(payer), { network: card.price.network as "hedera:testnet" });
    this.pay = wrapFetchWithPayment(fetch, new x402Client().register("hedera:*", new ExactHederaScheme(signer))) as typeof fetch;
  }

  /** Connect by API base URL: reads /.well-known/agent.json for the endpoint, price and verdict signer. */
  static async connect(baseUrl: string, opts: { payer: Payer }): Promise<Naysayer> {
    const base = baseUrl.replace(/\/+$/, "");
    const r = await fetch(`${base}/.well-known/agent.json`);
    if (!r.ok) throw new NaysayerError(`agent card not found at ${base}`, r.status);
    const card = (await r.json()) as AgentCard;
    // Always call the host we were pointed at (the card's endpoint may be a different public URL).
    return new Naysayer({ ...card, endpoint: `${base}/v1/verdict` }, opts.payer, base);
  }

  /**
   * Discover Naysayer by ENS name (ENSv2 on Sepolia): resolves the ENSIP-26 text record
   * `agent-endpoint[web]`, then loads the agent card from that URL. Nothing is hard-coded.
   */
  static async fromEns(name: string, opts: { payer: Payer; rpcUrl?: string }): Promise<Naysayer> {
    const client = createPublicClient({ chain: sepolia, transport: http(opts.rpcUrl ?? "https://ethereum-sepolia-rpc.publicnode.com") });
    const text = (key: string) => client.getEnsText({ name: normalize(name), key, universalResolverAddress: ENS_UNIVERSAL_RESOLVER_SEPOLIA });
    const url = await text("agent-endpoint[web]");
    if (!url) throw new NaysayerError(`ENS name ${name} has no agent-endpoint[web] record`, 404);
    const ns = await Naysayer.connect(url, opts);
    // ENS is the trust anchor: the verdict signer published under the name must match the one the endpoint serves.
    const signer = await text("naysayer.verdict-signer");
    if (signer && signer.toLowerCase() !== ns.card.verdictSigner.toLowerCase()) {
      throw new NaysayerError(`verdict signer mismatch: ENS says ${signer}, endpoint says ${ns.card.verdictSigner}`, 409);
    }
    return new Naysayer(signer ? { ...ns.card, verdictSigner: signer as Address } : ns.card, opts.payer, `ens:${name} -> ${url}${signer ? " (signer pinned by ENS)" : ""}`);
  }

  /** Pay $0.01 and get a verdict. Throws NaysayerError on 4xx/5xx (you are not charged on 400/503). */
  async check(input: CheckInput): Promise<VerdictResponse> {
    const intent = { ...input, deadline: input.deadline ?? Math.floor(Date.now() / 1000) + 300 };
    const parsed = IntentSchema.parse(intent); // validate locally before paying
    const wire = { ...intent, amountIn: String(parsed.amountIn), minAmountOut: String(parsed.minAmountOut), nonce: String(parsed.nonce) };
    const res = await this.pay(this.card.endpoint, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ intent: wire }) });
    const text = await res.text();
    if (!res.ok) throw new NaysayerError(`naysayer responded ${res.status}`, res.status, safeJson(text));
    const v = JSON.parse(text) as Omit<VerdictResponse, "payment" | "signatureValid">;
    const hdr = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");
    const payment = hdr ? (decodePaymentResponseHeader(hdr) as VerdictResponse["payment"]) : null;
    const recovered = await recoverTypedDataAddress({
      domain: verdictDomain(parsed.chain, parsed.vault),
      types: verdictTypes,
      primaryType: "Verdict",
      message: { ...v.verdict, issuedAt: BigInt(v.verdict.issuedAt), hcsSeq: BigInt(v.verdict.hcsSeq), hcsTopic: BigInt(v.verdict.hcsTopic) },
      signature: v.sig,
    }).catch(() => null);
    return { ...v, payment, signatureValid: !!recovered && recovered.toLowerCase() === this.card.verdictSigner.toLowerCase() };
  }
}

function safeJson(s: string) {
  try {
    return JSON.parse(s);
  } catch {
    return s.slice(0, 500);
  }
}

export { HEDERA_TESTNET, Reason, reasonName, idToAddress, addressToId } from "@naysayer/core";
