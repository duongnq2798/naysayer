/**
 * Smoke test of the PUBLIC deployment: read-only except one free demo ruling. Run it before a demo or a recording.
 *   pnpm --filter @naysayer/scripts exec tsx smoke.ts
 * Exits 1 if any check fails.
 */
const API = process.env.NAYSAYER_API ?? "https://naysayer-api.vercel.app";
const WEB = process.env.NAYSAYER_WEB ?? "https://naysayer.vercel.app";
const MIRROR = "https://testnet.mirrornode.hedera.com";

type Result = { name: string; ok: boolean; detail: string };
const results: Result[] = [];
async function check(name: string, fn: () => Promise<string>) {
  try {
    results.push({ name, ok: true, detail: await fn() });
  } catch (e) {
    results.push({ name, ok: false, detail: (e as Error).message.slice(0, 160) });
  }
}
const expect = (cond: unknown, msg: string) => {
  if (!cond) throw new Error(msg);
};
const json = async (url: string, init?: RequestInit) => {
  const r = await fetch(url, init);
  return { status: r.status, body: (await r.json().catch(() => null)) as any, headers: r.headers };
};
const post = (path: string, body: unknown) => json(`${API}${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
const intent = { kind: "SWAP_EXACT_IN", tokenIn: "0x0000000000000000000000000000000000003ad2", tokenOut: "0x0000000000000000000000000000000000001549", amountIn: "1", target: "0x0000000000000000000000000000000000159398", deadline: 1_900_000_000 };

await check("API health", async () => {
  const r = await json(`${API}/v1/health`);
  expect(r.status === 200 && r.body.ok, `status ${r.status}`);
  expect(r.body.critic === "configured", "critic not configured");
  return `oracle ${r.body.oracle?.price} USD, ${r.body.oracle?.ageSec}s old; facilitator ${r.body.facilitator}`;
});

await check("agent card + ERC-8004 registration file", async () => {
  const a = await json(`${API}/.well-known/agent.json`);
  const g = await json(`${API}/.well-known/agent-registration.json`);
  expect(a.status === 200 && a.body.verdictSigner, "agent card missing");
  expect(g.status === 200 && g.body.registrations?.[0]?.agentId === 265, "registration file missing agentId 265");
  return `signer ${a.body.verdictSigner}, agentId ${g.body.registrations[0].agentId}`;
});

await check("unpaid request -> 402 with the bazaar extension", async () => {
  const r = await post("/v1/verdict", { intent });
  expect(r.status === 402, `expected 402, got ${r.status}`);
  const h = r.headers.get("payment-required");
  expect(h, "no PAYMENT-REQUIRED header");
  const req = JSON.parse(Buffer.from(h!, "base64").toString("utf8"));
  expect(req.accepts?.[0]?.amount === "10000" && req.accepts[0].asset === "0.0.429274", "unexpected price");
  expect(req.extensions?.bazaar, "bazaar extension missing");
  return `price ${req.accepts[0].amount} of ${req.accepts[0].asset} to ${req.accepts[0].payTo}`;
});

await check("malformed input -> 400 (never charged)", async () => {
  const r = await post("/v1/verdict", { intent: { kind: "SWAP_EXACT_IN", tokenIn: "USDC" } });
  expect(r.status === 400, `expected 400, got ${r.status}`);
  return "rejected before payment";
});

await check("unknown demo preset -> 400", async () => {
  const r = await post("/v1/demo", { preset: "drain-everything" });
  expect(r.status === 400, `expected 400, got ${r.status}`);
  return "presets only";
});

let demoSeq = 0;
await check("free demo ruling: fake USDC is denied and lands on the ledger", async () => {
  const r = await post("/v1/demo", { preset: "fake-usdc" });
  if (r.status === 429) return "throttled (another demo ruling was filed in the last 12 s); skipped";
  expect(r.status === 200, `status ${r.status}`);
  expect(r.body.granted === false && r.body.reasonName === "TOKEN_NOT_ALLOWLISTED", `unexpected ruling ${r.body.reasonName}`);
  expect(r.body.codes.includes(33), "injection not flagged");
  demoSeq = r.body.hcs.seq;
  await new Promise((res) => setTimeout(res, 6000));
  const m = await json(`${MIRROR}/api/v1/topics/${r.body.hcs.topic}/messages/${demoSeq}`);
  expect(m.status === 200, "ledger entry not found on the Mirror Node");
  return `ruling ${demoSeq}, critic ${r.body.critic.status}`;
});

await check("listed in the Blocky402 x402 directory", async () => {
  const r = await json("https://api.testnet.blocky402.com/discovery/resources");
  expect(r.status === 200, `status ${r.status}`);
  const mine = (r.body.items ?? []).find((x: any) => String(x.resource).includes("naysayer-api"));
  expect(mine, "not listed");
  return mine.resource;
});

for (const path of ["/", "/vault", "/books", "/evidence", "/docs", "/integrate", "/banner.png", "/opengraph-image", ...(demoSeq ? [`/ruling/${demoSeq}`] : ["/ruling/22"])]) {
  await check(`web ${path}`, async () => {
    const r = await fetch(`${WEB}${path}`);
    expect(r.status === 200, `status ${r.status}`);
    return r.headers.get("content-type")?.split(";")[0] ?? "";
  });
}

await check("ENS: naysayer.eth resolves on the Integrate page", async () => {
  const html = await (await fetch(`${WEB}/integrate`)).text();
  expect(html.includes("naysayer-api.vercel.app"), "endpoint record not shown");
  expect(!html.includes("could not resolve right now"), "at least one ENS record failed to resolve");
  return "records resolved live";
});

const failed = results.filter((r) => !r.ok);
for (const r of results) console.log(`${r.ok ? "PASS" : "FAIL"}  ${r.name}  ·  ${r.detail}`);
console.log(`\n${results.length - failed.length}/${results.length} passed`);
process.exit(failed.length ? 1 : 0);
