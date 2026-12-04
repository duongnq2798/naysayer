/** Reason codes, identical to contracts/src/NaysayerTypes.sol `library Reason`. */
export const Reason = {
  OK: 0,
  PAUSED: 1,
  NOT_EXECUTOR: 2,
  TOKEN_NOT_ALLOWLISTED: 3,
  TARGET_NOT_ALLOWLISTED: 4,
  OVER_TRADE_CAP: 5,
  OVER_DAILY_CAP: 6,
  FEED_STALE: 7,
  FEED_INVALID: 8,
  SLIPPAGE_TOO_LOOSE: 9,
  POOL_DRIFT: 10,
  COOLDOWN: 11,
  EXPIRED: 12,
  BAD_NONCE: 13,
  VERDICT_MISSING: 14,
  VERDICT_INVALID: 15,
  SWAP_FAILED: 16,
  CRITIC_REFUSED: 32,
  INJECTION_SUSPECTED: 33,
} as const;

export type ReasonName = keyof typeof Reason;
export type ReasonCode = (typeof Reason)[ReasonName];

const byCode = new Map<number, ReasonName>(
  Object.entries(Reason).map(([k, v]) => [v, k as ReasonName]),
);

export function reasonName(code: number): ReasonName | `UNKNOWN_${number}` {
  return byCode.get(code) ?? `UNKNOWN_${code}`;
}

/** One plain-English line per reason, for the UI and API responses. */
export const reasonText: Record<ReasonName, string> = {
  OK: "All checks passed.",
  PAUSED: "The vault owner paused trading.",
  NOT_EXECUTOR: "The caller is not the vault's executor.",
  TOKEN_NOT_ALLOWLISTED: "A token is not on the mandate's allowlist (checked by token ID, never by name).",
  TARGET_NOT_ALLOWLISTED: "The router or recipient is not on the allowlist.",
  OVER_TRADE_CAP: "The trade is larger than the per-trade cap.",
  OVER_DAILY_CAP: "The trade would exceed today's cap.",
  FEED_STALE: "The price oracle is older than the mandate allows.",
  FEED_INVALID: "The price oracle returned an unusable answer.",
  SLIPPAGE_TOO_LOOSE: "The minimum output is below the oracle-implied floor.",
  POOL_DRIFT: "The pool quote is far worse than the oracle price.",
  COOLDOWN: "Too soon after the last execution.",
  EXPIRED: "The intent's deadline has passed.",
  BAD_NONCE: "Replay or out-of-order nonce.",
  VERDICT_MISSING: "The vault requires a Naysayer verdict and none was given.",
  VERDICT_INVALID: "The verdict signature, intent hash or age is wrong.",
  SWAP_FAILED: "The router call failed; no funds moved.",
  CRITIC_REFUSED: "The critic tightened the verdict to DENIED.",
  INJECTION_SUSPECTED: "Instruction-like text was found in untrusted input (memo or token metadata).",
};
