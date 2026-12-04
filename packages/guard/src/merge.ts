import { Reason } from "@naysayer/core";

export type Deterministic = { granted: boolean; reason: number; failing: number[]; injectionHeuristic: boolean };
export type CriticVote = { decision: "AGREE" | "DENY"; code?: "CRITIC_REFUSED" | "INJECTION_SUSPECTED" } | null;

/**
 * Tighten-only merge. There is no path where the critic (or anything else) turns DENIED into GRANTED:
 * granted = deterministic.granted AND critic did not deny AND the injection heuristic did not fire.
 * The first deterministic failure stays the primary reason; critic codes are appended.
 */
export function mergeVerdict(d: Deterministic, critic: CriticVote) {
  const codes = [...d.failing];
  const criticDenies = critic?.decision === "DENY";
  if (criticDenies) codes.push(Reason[critic.code ?? "CRITIC_REFUSED"]);
  if (d.injectionHeuristic && !codes.includes(Reason.INJECTION_SUSPECTED)) codes.push(Reason.INJECTION_SUSPECTED);
  const granted = d.granted && !criticDenies && !d.injectionHeuristic;
  const reason = granted ? Reason.OK : (codes[0] ?? Reason.CRITIC_REFUSED);
  return { granted, reason, codes: [...new Set(codes)] };
}
