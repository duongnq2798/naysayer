import { randomUUID } from "node:crypto";
import type { Address, Hex } from "viem";
import { HEDERA_TESTNET, Reason, addressToId, intentHash, reasonName, reasonText, type Intent, type ReasonName } from "@naysayer/core";
import { runChecks, type CheckDeps, type CheckResult, type MandateOverrides } from "./checks.js";
import { runCritic, type CriticResult } from "./critic.js";
import { mergeVerdict } from "./merge.js";
import { HcsWriter, VerdictSigner, topicNum, type HcsReceipt } from "./ledger.js";

export type GuardConfig = { writer: HcsWriter; signer: VerdictSigner; topics: { verdicts: string; books: string }; secondPrice?: CheckDeps["secondPrice"] };

export type GuardVerdict = {
  id: string;
  granted: boolean;
  reason: number;
  reasonName: string;
  explanation: string;
  codes: number[];
  checks: CheckResult["checks"];
  oracle?: CheckResult["oracle"];
  quote?: CheckResult["quote"];
  tokens: CheckResult["tokens"];
  /** The paid second price, when one was bought (or reused from cache) for this ruling. */
  secondPrice?: CheckResult["secondPrice"];
  critic: { status: string; model: string; decision?: string; code?: string; rationale?: string; costUsd: number };
  intentHash: Hex;
  verdict: { intentHash: Hex; granted: boolean; reason: number; issuedAt: string; hcsSeq: string; hcsTopic: string };
  sig: Hex;
  signer: Address;
  hcs: HcsReceipt & { url: string };
};

function actionSummary(it: Intent): string {
  // Hedera entity IDs only make sense on Hedera; on Tachi keep the raw EVM address.
  const id = (a: string) => (it.chain === "hedera:testnet" ? (addressToId(a) ?? a) : a);
  return it.kind === "SWAP_EXACT_IN"
    ? `SWAP ${id(it.tokenIn)}>${id(it.tokenOut)} in=${it.amountIn} min=${it.minAmountOut}`
    : `TRANSFER ${id(it.tokenIn)} in=${it.amountIn} to=${id(it.target)}`;
}

const ZERO = "0x0000000000000000000000000000000000000000" as Address;

/**
 * Steps 4-7 of the request pipeline (docs/SPEC.md §4.1): checks -> critic -> HCS -> sign.
 * Payment verify happens before this and settle after it (apps/api); nothing here touches money.
 */
export async function decide(
  cfg: GuardConfig,
  it: Intent,
  opts: { caller: string; price: string; overrides?: MandateOverrides },
): Promise<GuardVerdict> {
  const ih = intentHash(it);
  const checks = await runChecks(it, opts.overrides, { secondPrice: cfg.secondPrice });
  const critic: CriticResult = await runCritic(it, checks);
  const injectionHeuristic = checks.signals.some((s) => s.includes("instruction-like"));
  const merged = mergeVerdict(
    { granted: checks.granted, reason: checks.reason, failing: checks.failing, injectionHeuristic },
    critic.status === "ok" ? critic.out : null,
  );
  const criticTag = critic.status === "ok" ? `${critic.model.split("-")[1]}:${critic.out.decision}` : critic.status;
  const id = randomUUID();
  const issuedAt = Math.floor(Date.now() / 1000);
  const rn = reasonName(merged.reason);

  // Anchor on HCS BEFORE signing / settling: the signature commits to this sequence number.
  // The reasoning goes on the ledger too, so a ruling can be read and shared without trusting our server.
  // One HCS chunk is 1,024 bytes: the rationale is trimmed until the message fits.
  const firstFail = checks.checks.find((c) => !c.ok);
  const base = {
    v: 1,
    t: "verdict",
    id,
    ih,
    chain: it.chain,
    vault: it.vault,
    caller: opts.caller,
    g: merged.granted,
    r: merged.reason,
    rn,
    c: merged.codes,
    crit: criticTag,
    a: actionSummary(it),
    d: firstFail ? firstFail.detail.slice(0, 200) : undefined,
    px: opts.price,
    ts: issuedAt,
  };
  let cr = critic.status === "ok" ? critic.out.rationale.slice(0, 300) : undefined;
  while (cr && Buffer.byteLength(JSON.stringify({ ...base, cr }), "utf8") > 1000) cr = cr.slice(0, Math.max(0, cr.length - 40));
  const hcs = await cfg.writer.submit(cfg.topics.verdicts, { ...base, cr: cr || undefined });

  const verdict = {
    intentHash: ih,
    granted: merged.granted,
    reason: merged.reason,
    issuedAt: BigInt(issuedAt),
    hcsSeq: BigInt(hcs.seq),
    hcsTopic: topicNum(hcs.topic),
  };
  const sig = await cfg.signer.sign(it.chain, it.vault === ZERO ? ZERO : (it.vault as Address), verdict);

  const explanation = merged.granted
    ? "GRANTED: every check passed and the critic did not object."
    : `DENIED (${rn}): ${reasonText[rn as ReasonName] ?? ""}${critic.status === "ok" && critic.out.decision === "DENY" ? ` Critic: ${critic.out.rationale}` : ""}`;

  return {
    id,
    granted: merged.granted,
    reason: merged.reason,
    reasonName: rn,
    explanation,
    codes: merged.codes,
    checks: checks.checks,
    oracle: checks.oracle,
    quote: checks.quote,
    tokens: checks.tokens,
    secondPrice: checks.secondPrice,
    critic:
      critic.status === "ok"
        ? { status: "ok", model: critic.model, decision: critic.out.decision, code: critic.out.code, rationale: critic.out.rationale, costUsd: critic.costUsd }
        : { status: critic.status, model: critic.model, rationale: critic.reason, costUsd: critic.costUsd },
    intentHash: ih,
    verdict: {
      intentHash: ih,
      granted: merged.granted,
      reason: merged.reason,
      issuedAt: String(issuedAt),
      hcsSeq: String(hcs.seq),
      hcsTopic: String(verdict.hcsTopic),
    },
    sig,
    signer: cfg.signer.address,
    hcs: { ...hcs, url: `${HEDERA_TESTNET.hashscan}/topic/${hcs.topic}/message/${hcs.seq}` },
  };
}

export { Reason };
