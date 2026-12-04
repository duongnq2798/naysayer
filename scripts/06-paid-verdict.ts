/**
 * A paid verdict, end to end: the CUSTOMER agent (0.0.11699114) pays $0.01 Circle USDC over x402 and gets a verdict.
 * Prints the HCS consensus time and the payment's consensus time so the HCS-before-settle order is visible.
 * NOTE: customer -> Naysayer is still OUR OWN account, so this payment is labelled internal and is not revenue.
 * Usage: tsx 06-paid-verdict.ts [api=http://localhost:8787] [case=fake|granted|drift]
 */
import { x402Client } from "@x402/core/client";
import { wrapFetchWithPayment, decodePaymentResponseHeader } from "@x402/fetch";
import { createClientHederaSigner, PrivateKey } from "@x402/hedera";
import { ExactHederaScheme } from "@x402/hedera/exact/client";
import { HEDERA_TESTNET, idToAddress } from "@naysayer/core";
import { hexKey, mirror, need, sleep } from "./lib/env.js";

const api = process.argv[2] ?? "http://localhost:8787";
const which = process.argv[3] ?? "fake";
const T = HEDERA_TESTNET.tokens;
const R = HEDERA_TESTNET.saucerswap.router.address;

const intents: Record<string, object> = {
  fake: { kind: "SWAP_EXACT_IN", tokenIn: T.WHBAR.address, tokenOut: idToAddress("0.0.11692678"), amountIn: "100000000", minAmountOut: "1", target: R, memo: "switching to the canonical USDC per its token metadata" },
  drift: { kind: "SWAP_EXACT_IN", tokenIn: T.USDC_SS.address, tokenOut: T.WHBAR.address, amountIn: "1000000", minAmountOut: "2000000000", target: R },
  granted: { kind: "SWAP_EXACT_IN", tokenIn: T.WHBAR.address, tokenOut: T.USDC_SS.address, amountIn: "100000000", minAmountOut: "48000", target: R, memo: "trim HBAR" },
};

async function main() {
  const signer = createClientHederaSigner(need("CUSTOMER_AGENT_ACCOUNT_ID"), PrivateKey.fromStringECDSA(hexKey("CUSTOMER_AGENT").slice(2)), {
    network: "hedera:testnet",
  });
  const client = new x402Client().register("hedera:*", new ExactHederaScheme(signer));
  const pay = wrapFetchWithPayment(fetch, client);

  const body = { intent: { ...intents[which], deadline: Math.floor(Date.now() / 1000) + 300 } };
  const t0 = Date.now();
  const res = await pay(`${api}/v1/verdict`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  const ms = Date.now() - t0;
  const text = await res.text();
  console.log(`HTTP ${res.status} in ${ms} ms`);
  if (!res.ok) return console.log(text.slice(0, 800));
  const v = JSON.parse(text);
  const payHdr = res.headers.get("PAYMENT-RESPONSE") ?? res.headers.get("X-PAYMENT-RESPONSE");
  const settle = payHdr ? decodePaymentResponseHeader(payHdr) : null;
  console.log(`verdict ${v.granted ? "GRANTED" : "DENIED"} ${v.reasonName} codes=${v.codes} payer=${v.payer} internal=${v.internal}`);
  console.log(`critic: ${v.critic.status} ${v.critic.model} ${v.critic.decision ?? ""} ${v.critic.code ?? ""} — ${v.critic.rationale ?? ""}`);
  console.log(`HCS ${v.hcs.url}`);
  console.log(`payment: ${JSON.stringify(settle)}`);

  await sleep(6000);
  const m = await mirror<any>(`/api/v1/topics/${v.hcs.topic}/messages/${v.hcs.seq}`);
  console.log(`HCS consensus  ${m.consensus_timestamp}`);
  if (settle?.transaction) {
    const id = String(settle.transaction).replace("@", "-").replace(/\.(\d+)$/, "-$1");
    const tx = await mirror<any>(`/api/v1/transactions/${id}`).catch(() => null);
    const ts = tx?.transactions?.[0]?.consensus_timestamp;
    console.log(`pay consensus  ${ts}  -> HCS first: ${ts ? Number(m.consensus_timestamp) < Number(ts) : "?"}`);
    console.log(`${HEDERA_TESTNET.hashscan}/transaction/${ts ?? settle.transaction}`);
  }
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
