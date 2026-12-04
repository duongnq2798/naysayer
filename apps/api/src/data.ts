/**
 * Naysayer pays for one of its own inputs: a second, independent HBAR price from a third-party x402 service on
 * hedera:testnet (Vouch, run by another team), paid from Naysayer's own account in the USDC it earns.
 * One purchase is reused for 60 seconds. Every purchase is written to the public books with its payment transaction.
 */
import { waitUntil } from "@vercel/functions";
import { x402Client } from "@x402/core/client";
import { decodePaymentResponseHeader, wrapFetchWithPayment } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import type { HcsWriter, SecondPrice } from "@naysayer/guard";

const FEED_URL = process.env.SECOND_PRICE_URL ?? "https://usevouch.fly.dev/v1/price?pair=HBAR-USDC";
const FEED_NAME = "Vouch x402 feed";
const COST_ATOMIC = "5000"; // 0.005 USDC, as quoted by the feed's 402 challenge
const ASSET = "0.0.429274";
const PAY_TO = "0.0.11726403";
const TTL_MS = 60_000;

export function makeSecondPrice(opts: { accountId: string; privateKeyHex: string; writer: HcsWriter; booksTopic: string }) {
  if (process.env.SECOND_PRICE === "off") return undefined;
  const signer = createClientHederaSigner(opts.accountId, PrivateKey.fromStringECDSA(opts.privateKeyHex.replace(/^0x/, "")), { network: "hedera:testnet" });
  const pay = wrapFetchWithPayment(fetch, new x402Client().register("hedera:*", new ExactHederaScheme(signer)));
  let cache: { at: number; value: SecondPrice } | null = null;

  /** `ttlMs`: how old a reused price may be. Paid rulings use 60 s; free demo rulings accept 10 minutes. */
  return async function secondPrice(ttlMs: number = TTL_MS): Promise<SecondPrice | null> {
    if (cache && Date.now() - cache.at < ttlMs) return { ...cache.value, cached: true };
    try {
      const res = await pay(FEED_URL, { signal: AbortSignal.timeout(9_000) });
      if (!res.ok) return null;
      const j = (await res.json()) as { price?: number; status?: string; receiptUrl?: string };
      if (typeof j.price !== "number" || !(j.price > 0) || (j.status && j.status !== "AGREED")) return null;
      const h = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");
      const settle = h ? (decodePaymentResponseHeader(h) as { transaction?: string }) : null;
      const value: SecondPrice = { price: j.price, source: FEED_NAME, tx: settle?.transaction, receipt: j.receiptUrl, cached: false, costAtomic: COST_ATOMIC, payTo: PAY_TO };
      cache = { at: Date.now(), value };
      // The purchase goes on the books, with the payment transaction anyone can open on HashScan.
      waitUntil(
        opts.writer
          .submit(opts.booksTopic, { v: 1, t: "cost", amt: COST_ATOMIC, asset: ASSET, to: PAY_TO, what: "data:x402 HBAR price (usevouch.fly.dev, third party)", tx: settle?.transaction })
          .catch((e) => console.error("books data-cost write failed", e)),
      );
      return value;
    } catch {
      return null; // the feed is someone else's service: if it is down, the ruling says so and rests on one oracle
    }
  };
}
