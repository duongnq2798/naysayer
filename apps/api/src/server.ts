/**
 * NAYSAYER Guard API (docs/SPEC.md §4).
 * POST /v1/verdict is paid ($0.01 USDC over x402 on hedera:testnet). Order of operations:
 *   x402 verify  ->  checks -> critic -> HCS anchor -> EIP-712 sign (handler)  ->  x402 settle  ->  books line.
 * The facilitator only settles after the handler succeeds, so a verdict is anchored on HCS before money moves.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { readFileSync, existsSync } from "node:fs";
import { resolve, dirname } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { Hono } from "hono";
import { cors } from "hono/cors";
import { serve } from "@hono/node-server";
import { HTTPFacilitatorClient } from "@x402/core/server";
import { paymentMiddleware, x402ResourceServer } from "@x402/hono";
import { ExactHederaScheme } from "@x402/hedera/exact/server";
import { z } from "zod";
import { HEDERA_TESTNET, IntentSchema, Reason, reasonName } from "@naysayer/core";
import { HcsWriter, VerdictSigner, decide, readOracle, type GuardVerdict } from "@naysayer/guard";

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");
config({ path: resolve(ROOT, ".env"), quiet: true });
const need = (k: string) => {
  const v = process.env[k];
  if (!v) throw new Error(`missing env ${k}`);
  return v;
};

const deployments = existsSync(resolve(ROOT, "deployments/hedera-testnet.json"))
  ? JSON.parse(readFileSync(resolve(ROOT, "deployments/hedera-testnet.json"), "utf8"))
  : {};
const topics = {
  verdicts: process.env.HCS_VERDICTS_TOPIC ?? deployments.topics?.verdicts,
  books: process.env.HCS_BOOKS_TOPIC ?? deployments.topics?.books,
};
if (!topics.verdicts || !topics.books) throw new Error("HCS topics missing: run scripts/03-topics.ts or set HCS_*_TOPIC");

const PAY_TO = need("NAYSAYER_ACCOUNT_ID");
const PRICE = { asset: HEDERA_TESTNET.x402.asset, amount: HEDERA_TESTNET.x402.priceAtomic };
const PRICE_TAG = `${PRICE.amount}@${PRICE.asset}`;
const OWN_ACCOUNTS = new Set([PAY_TO, process.env.TREASURY_AGENT_ACCOUNT_ID, process.env.CUSTOMER_AGENT_ACCOUNT_ID].filter(Boolean));
const PUBLIC_URL = process.env.PUBLIC_API_URL ?? `http://localhost:${process.env.PORT ?? 8787}`;

const writer = new HcsWriter(PAY_TO, need("NAYSAYER_PRIVATE_KEY"));
const signer = new VerdictSigner(need("NAYSAYER_VERDICT_PRIVATE_KEY") as `0x${string}`);

type ReqStore = { payer?: string; verdict?: GuardVerdict };
const als = new AsyncLocalStorage<ReqStore>();

const facilitator = new HTTPFacilitatorClient({ url: process.env.X402_FACILITATOR ?? HEDERA_TESTNET.x402.facilitator });
const resourceServer = new x402ResourceServer(facilitator)
  .register(HEDERA_TESTNET.x402.network, new ExactHederaScheme())
  .onAfterVerify(async (ctx) => {
    const s = als.getStore();
    if (s && ctx.result.payer) s.payer = ctx.result.payer;
  })
  .onAfterSettle(async (ctx) => {
    const s = als.getStore();
    const from = ctx.result.payer ?? s?.payer ?? "unknown";
    const ext = !OWN_ACCOUNTS.has(from);
    await writer
      .submit(topics.books, {
        v: 1,
        t: "rev",
        amt: PRICE.amount,
        asset: PRICE.asset,
        from,
        ext,
        tx: ctx.result.transaction,
        ref: s?.verdict ? `verdict:${s.verdict.hcs.seq}` : undefined,
        ...(ext ? {} : { note: "internal: our own account, not revenue" }),
      })
      .catch((e) => console.error("books write failed", e));
  })
  .onSettleFailure(async (ctx) => {
    const s = als.getStore();
    await writer
      .submit(topics.books, { v: 1, t: "settle_failed", ref: s?.verdict ? `verdict:${s.verdict.hcs.seq}` : "unknown", from: s?.payer, err: ctx.error.message.slice(0, 200) })
      .catch(() => {});
  });

const app = new Hono();
app.use("*", cors());
app.use("/v1/verdict", async (_c, next) => als.run({}, next));

// Validate BEFORE asking for payment: malformed input is rejected unpaid (400).
const Body = z.object({
  intent: IntentSchema,
  context: z.object({ mandate: z.object({ maxOracleAge: z.number(), maxSlippageBps: z.number(), maxDriftBps: z.number() }).partial().optional() }).optional(),
});
app.post("/v1/verdict", async (c, next) => {
  const raw = await c.req.raw.clone().json().catch(() => null);
  const parsed = Body.safeParse(raw);
  if (!parsed.success) return c.json({ error: "invalid intent", issues: parsed.error.issues.slice(0, 5) }, 400);
  return next();
});

app.use(
  paymentMiddleware(
    {
      "POST /v1/verdict": {
        accepts: [{ scheme: "exact", price: PRICE, network: HEDERA_TESTNET.x402.network, payTo: PAY_TO, maxTimeoutSeconds: 120 }],
        description: "NAYSAYER pre-trade verdict: deterministic checks + Claude critic, anchored on Hedera HCS, EIP-712 signed",
        mimeType: "application/json",
      },
    } as any,
    resourceServer,
  ),
);

const limiter = new Map<string, number[]>();
app.post("/v1/verdict", async (c) => {
  const s = als.getStore() ?? {};
  const payer = s.payer ?? "unknown";
  const now = Date.now();
  const hits = (limiter.get(payer) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= 30) return c.json({ error: "rate limit: 30/min per payer" }, 429);
  limiter.set(payer, [...hits, now]);

  const body = Body.parse(await c.req.json());
  try {
    const v = await decide({ writer, signer, topics }, body.intent, {
      caller: payer,
      price: PRICE_TAG,
      overrides: body.context?.mandate,
    });
    s.verdict = v;
    if (v.critic.costUsd > 0) {
      // Inference is paid off chain in USD: recorded as a cost line with the estimate method (token usage x list price).
      void writer
        .submit(topics.books, { v: 1, t: "cost", amt: v.critic.costUsd.toFixed(6), unit: "USD", what: `inference:${v.critic.model} (off-chain, tokens x list price)`, ref: `verdict:${v.hcs.seq}` })
        .catch((e) => console.error("books cost write failed", e));
    }
    return c.json({ ...v, payer, price: PRICE_TAG, internal: OWN_ACCOUNTS.has(payer) });
  } catch (e) {
    console.error(e);
    // No verdict anchored -> fail the request so the payment is NOT settled.
    return c.json({ error: "guard unavailable (HCS or RPC); you were not charged", detail: (e as Error).message.slice(0, 200) }, 503);
  }
});

app.get("/v1/health", async (c) => {
  const o = await readOracle().catch(() => null);
  const oracle = o ? { feed: "Chainlink HBAR/USD", price: o.price, updatedAt: o.updatedAt, ageSec: o.ageSec } : null;
  return c.json({
    ok: true,
    network: HEDERA_TESTNET.x402.network,
    facilitator: HEDERA_TESTNET.x402.facilitator,
    topics,
    vault: deployments.vault?.address ?? null,
    signer: signer.address,
    critic: process.env.ANTHROPIC_API_KEY ? "configured" : "unavailable (deterministic only)",
    oracle,
  });
});

app.get("/v1/verdict/:topic/:seq", async (c) => {
  const { topic, seq } = c.req.param();
  if (topic !== topics.verdicts) return c.json({ error: "unknown topic" }, 404);
  const r = await fetch(`${HEDERA_TESTNET.mirror}/api/v1/topics/${topic}/messages/${Number(seq)}`);
  if (!r.ok) return c.json({ error: "not found" }, 404);
  const m = (await r.json()) as { message: string; consensus_timestamp: string; sequence_number: number };
  return c.json({ seq: m.sequence_number, consensusTimestamp: m.consensus_timestamp, verdict: JSON.parse(Buffer.from(m.message, "base64").toString("utf8")) });
});

app.get("/.well-known/agent.json", (c) =>
  c.json({
    name: "NAYSAYER",
    description: "The agent that gets paid to say no. Pre-trade verdicts for autonomous agents, anchored on Hedera HCS.",
    endpoint: `${PUBLIC_URL}/v1/verdict`,
    price: { amount: PRICE.amount, asset: PRICE.asset, network: HEDERA_TESTNET.x402.network, usd: "0.01" },
    payTo: PAY_TO,
    verdictSigner: signer.address,
    topics,
    vault: deployments.vault ?? null,
    ens: process.env.ENS_NAME ?? null,
    reasons: Object.fromEntries(Object.entries(Reason).map(([k, v]) => [v, k])),
  }),
);

app.get("/", (c) => c.text(`NAYSAYER guard API. POST /v1/verdict (x402, $0.01). Reason ${Reason.OK} = ${reasonName(0)}.`));

const port = Number(process.env.PORT ?? 8787);
serve({ fetch: app.fetch, port }, () => console.log(`naysayer api on :${port} (payTo ${PAY_TO}, topics ${topics.verdicts}/${topics.books})`));
