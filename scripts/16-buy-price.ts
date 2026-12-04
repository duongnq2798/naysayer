/**
 * Naysayer buys an input: one paid call to a third-party x402 price feed on hedera:testnet (Vouch, run by another
 * team), paid from Naysayer's own account in the same USDC it earns. Prints the response and the settlement.
 * Usage: tsx 16-buy-price.ts [url]
 */
import { x402Client } from "@x402/core/client";
import { wrapFetchWithPayment, decodePaymentResponseHeader } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { hexKey, need } from "./lib/env.js";

const url = process.argv[2] ?? "https://usevouch.fly.dev/v1/price?pair=HBAR-USDC";
const signer = createClientHederaSigner(need("NAYSAYER_ACCOUNT_ID"), PrivateKey.fromStringECDSA(hexKey("NAYSAYER").slice(2)), { network: "hedera:testnet" });
const pay = wrapFetchWithPayment(fetch, new x402Client().register("hedera:*", new ExactHederaScheme(signer)));
const t0 = Date.now();
const res = await pay(url);
console.log(`HTTP ${res.status} in ${Date.now() - t0} ms`);
const body = await res.text();
try {
  const j = JSON.parse(body);
  console.log("keys:", Object.keys(j).join(", "));
  console.log(JSON.stringify({ ...j, sources: `(${j.sources?.length} sources)` }).slice(0, 600));
} catch {
  console.log(body.slice(0, 400));
}
const h = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");
console.log("settlement:", h ? JSON.stringify(decodePaymentResponseHeader(h)) : "(no header)");
process.exit(0);
