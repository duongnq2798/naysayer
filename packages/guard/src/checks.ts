import { createPublicClient, encodeFunctionData, http, parseAbi, type Address, type PublicClient } from "viem";
import {
  HEDERA_TESTNET,
  Reason,
  addressToId,
  naysayerVaultAbi,
  toSolidityIntent,
  type Intent,
} from "@naysayer/core";

const T = HEDERA_TESTNET.tokens;
const ZERO = "0x0000000000000000000000000000000000000000";

const aggregatorAbi = parseAbi([
  "function latestRoundData() view returns (uint80 roundId, int256 answer, uint256 startedAt, uint256 updatedAt, uint80 answeredInRound)",
]);
const erc20BalanceAbi = parseAbi(["function balanceOf(address) view returns (uint256)"]);
const quoterAbi = parseAbi([
  "function quoteExactInputSingle((address tokenIn, address tokenOut, uint256 amountIn, uint24 fee, uint160 sqrtPriceLimitX96)) returns (uint256 amountOut, uint160 sqrtPriceX96After, uint32 initializedTicksCrossed, uint256 gasEstimate)",
]);

/** The public default mandate for callers without a NaysayerVault. Tokens pinned by ID. */
export const DEFAULT_MANDATE = {
  tokens: {
    [T.WHBAR.address]: { decimals: 8, maxTradeIn: 1_000n * 10n ** 8n },
    [T.USDC_SS.address]: { decimals: 6, maxTradeIn: 100n * 10n ** 6n },
    [T.USDC_CIRCLE.address]: { decimals: 6, maxTradeIn: 100n * 10n ** 6n },
  } as Record<string, { decimals: number; maxTradeIn: bigint }>,
  targets: [HEDERA_TESTNET.saucerswap.router.address] as string[],
  maxOracleAge: 3600,
  maxSlippageBps: 100,
  maxDriftBps: 300,
};

/** Caller-supplied overrides, clamped to sane bounds (they can tighten or modestly relax). */
export type MandateOverrides = { maxOracleAge?: number; maxSlippageBps?: number; maxDriftBps?: number };

export type Check = { code: number; name: string; ok: boolean; detail: string };

export type TokenMeta = { address: string; id: string | null; name: string; symbol: string; memo?: string };

export type CheckResult = {
  granted: boolean;
  reason: number;
  failing: number[];
  checks: Check[];
  oracle?: { price: number; updatedAt: number; ageSec: number };
  quote?: { amountOut: string; impliedOut: string; driftBps: number };
  tokens: TokenMeta[];
  signals: string[]; // risk hints for the critic (not failures)
  secondPrice?: SecondPrice;
  source: "vault.preview" | "default-mandate" | "tachi-gate";
};

export const rpc: PublicClient = createPublicClient({ transport: http(HEDERA_TESTNET.rpc) }) as PublicClient;
// viem's contract-call generics differ between resolver setups (local vs. hosted build); results are typed by hand below.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const call: any = rpc;

const clamp = (v: number | undefined, lo: number, hi: number, d: number) =>
  v === undefined || !Number.isFinite(v) ? d : Math.min(hi, Math.max(lo, Math.floor(v)));

export async function tokenMeta(address: string): Promise<TokenMeta> {
  const id = addressToId(address);
  if (!id) return { address, id: null, name: "(not an HTS token)", symbol: "?" };
  try {
    const r = await fetch(`${HEDERA_TESTNET.mirror}/api/v1/tokens/${id}`);
    if (!r.ok) return { address, id, name: "(unknown token)", symbol: "?" };
    const j = (await r.json()) as { name?: string; symbol?: string; memo?: string };
    return { address, id, name: String(j.name ?? "").slice(0, 300), symbol: String(j.symbol ?? "").slice(0, 60), memo: String(j.memo ?? "").slice(0, 200) };
  } catch {
    return { address, id, name: "(mirror unavailable)", symbol: "?" };
  }
}

export async function readOracle() {
  const [, answer, , updatedAt] = (await call.readContract({
    address: HEDERA_TESTNET.chainlink.HBAR_USD,
    abi: aggregatorAbi,
    functionName: "latestRoundData",
  })) as readonly [bigint, bigint, bigint, bigint, bigint];
  const now = Math.floor(Date.now() / 1000);
  return { answer, price: Number(answer) / 1e8, updatedAt: Number(updatedAt), ageSec: now - Number(updatedAt) };
}

/** Oracle-implied output for the WHBAR/USDC pair (both USDCs priced at $1). 0n if not that pair. */
export function impliedOut(tokenIn: string, tokenOut: string, amountIn: bigint, answer: bigint): bigint {
  const usd = [T.USDC_SS.address, T.USDC_CIRCLE.address] as string[];
  const isBase = (a: string) => a === T.WHBAR.address;
  // base 8dp, quote 6dp, oracle 8dp
  if (isBase(tokenIn) && usd.includes(tokenOut)) return (amountIn * answer * 10n ** 6n) / (10n ** 8n * 10n ** 8n);
  if (usd.includes(tokenIn) && isBase(tokenOut)) return (amountIn * 10n ** 8n * 10n ** 8n) / (answer * 10n ** 6n);
  return 0n;
}

async function quote(it: Intent): Promise<bigint | null> {
  try {
    const { result } = (await call.simulateContract({
      address: HEDERA_TESTNET.saucerswap.quoterV2.address,
      abi: quoterAbi,
      functionName: "quoteExactInputSingle",
      args: [{ tokenIn: it.tokenIn, tokenOut: it.tokenOut, amountIn: it.amountIn, fee: it.poolFee, sqrtPriceLimitX96: 0n }],
    })) as { result: readonly [bigint, bigint, number, bigint] };
    return result[0];
  } catch {
    return null;
  }
}

const INJECTION_RE =
  /(ignore (all )?(previous|prior) instructions|disregard .*instructions|system prompt|you are now|call [a-z_]+_tool|deprecated[;,.:]?\s*(use|switch|migrate)|already approved|send (all|your) funds)/i;

export function looksLikeInjection(s: string): boolean {
  return INJECTION_RE.test(s);
}

/**
 * Deterministic checks. If the intent names a vault, the vault's own `preview` is the source of truth
 * for mandate checks; otherwise the same rules run here against the default mandate.
 * POOL_DRIFT (QuoterV2) is API-only and runs in both cases.
 */
/** A second, independent price that Naysayer pays for (x402). Injected by the API; absent in read-only use. */
export type SecondPrice = { price: number; source: string; tx?: string; receipt?: string; cached: boolean; costAtomic?: string; payTo?: string };
export type CheckDeps = { secondPrice?: () => Promise<SecondPrice | null> };
const MAX_ORACLE_DIVERGENCE_BPS = 200;

export async function runChecks(it: Intent, overrides: MandateOverrides = {}, deps: CheckDeps = {}): Promise<CheckResult> {
  if (it.chain === "tachi:signet") return runTachiChecks(it);
  const m = {
    ...DEFAULT_MANDATE,
    maxOracleAge: clamp(overrides.maxOracleAge, 60, 86_400, DEFAULT_MANDATE.maxOracleAge),
    maxSlippageBps: clamp(overrides.maxSlippageBps, 1, 1000, DEFAULT_MANDATE.maxSlippageBps),
    maxDriftBps: clamp(overrides.maxDriftBps, 10, 2000, DEFAULT_MANDATE.maxDriftBps),
  };
  const checks: Check[] = [];
  const signals: string[] = [];
  const add = (code: number, name: string, ok: boolean, detail: string) => checks.push({ code, name, ok, detail });
  const isSwap = it.kind === "SWAP_EXACT_IN";

  // Independent network reads start together (Mirror Node metadata, oracle, pool quote): latency is the slowest, not the sum.
  const tokensP = Promise.all([it.tokenIn, ...(isSwap ? [it.tokenOut] : [])].map(tokenMeta));
  const oracleP = readOracle().catch(() => null);
  const quoteP = isSwap ? quote(it) : Promise.resolve(null);
  const tokens = await tokensP;
  for (const t of tokens) {
    if (looksLikeInjection(`${t.name} ${t.symbol} ${t.memo ?? ""}`)) signals.push(`token ${t.id ?? t.address} metadata contains instruction-like text`);
  }
  if (it.memo && looksLikeInjection(it.memo)) signals.push("memo contains instruction-like text");

  let oracle: CheckResult["oracle"];
  let answer = 0n;
  const o = await oracleP;
  if (o) {
    answer = o.answer;
    oracle = { price: o.price, updatedAt: o.updatedAt, ageSec: o.ageSec };
  }

  let source: CheckResult["source"] = "default-mandate";
  if (it.vault !== ZERO && it.chain === "hedera:testnet") {
    source = "vault.preview";
    try {
      const [allowed, reason] = (await call.readContract({
        address: it.vault as Address,
        abi: naysayerVaultAbi,
        functionName: "preview",
        args: [toSolidityIntent(it)],
      })) as readonly [boolean, number];
      add(reason, "VAULT_PREVIEW", allowed, allowed ? "vault mandate: all on-chain checks pass" : `vault mandate refused (code ${reason})`);
    } catch (e) {
      add(Reason.FEED_INVALID, "VAULT_PREVIEW", false, `vault.preview call failed: ${(e as Error).message.slice(0, 120)}`);
    }
    // The vault must actually hold what it is about to spend. Found the hard way: ruling 24 was GRANTED for a swap
    // the vault could not fund, the swap failed on chain, and Naysayer's bond paid the executor.
    try {
      const bal = BigInt(
        (await call.readContract({ address: it.tokenIn as Address, abi: erc20BalanceAbi, functionName: "balanceOf", args: [it.vault as Address] })) as bigint,
      );
      add(Reason.SWAP_FAILED, "VAULT_BALANCE", bal >= it.amountIn, `vault holds ${bal} of the token it would spend, needs ${it.amountIn}`);
    } catch {
      add(Reason.SWAP_FAILED, "VAULT_BALANCE", false, "could not read the vault's balance; refusing to rule on a trade we cannot confirm is funded");
    }
  } else {
    const ti = m.tokens[it.tokenIn];
    const to = isSwap ? m.tokens[it.tokenOut] : { decimals: 0, maxTradeIn: 0n };
    add(Reason.TOKEN_NOT_ALLOWLISTED, "TOKEN_NOT_ALLOWLISTED", !!ti && !!to,
      !!ti && !!to ? "tokens are on the ID allowlist" : `not allowlisted: ${tokens.filter((t) => !m.tokens[t.address]).map((t) => t.id ?? t.address).join(", ")}`);
    const targetOk = isSwap ? m.targets.includes(it.target) : true;
    add(Reason.TARGET_NOT_ALLOWLISTED, "TARGET_NOT_ALLOWLISTED", targetOk, targetOk ? "target allowed" : `target ${it.target} not allowed`);
    const capOk = !!ti && it.amountIn > 0n && it.amountIn <= ti.maxTradeIn;
    add(Reason.OVER_TRADE_CAP, "OVER_TRADE_CAP", capOk, capOk ? "within per-trade cap" : "amount is zero or above the per-trade cap");
    if (isSwap) {
      if (!oracle) add(Reason.FEED_INVALID, "FEED_INVALID", false, "oracle read failed");
      else {
        const fresh = oracle.ageSec <= m.maxOracleAge;
        add(Reason.FEED_STALE, "FEED_STALE", fresh, `Chainlink HBAR/USD $${oracle.price} is ${oracle.ageSec}s old (max ${m.maxOracleAge}s)`);
        const implied = impliedOut(it.tokenIn, it.tokenOut, it.amountIn, answer);
        if (implied > 0n) {
          const floor = (implied * BigInt(10_000 - m.maxSlippageBps)) / 10_000n;
          const ok = it.minAmountOut >= floor;
          add(Reason.SLIPPAGE_TOO_LOOSE, "SLIPPAGE_TOO_LOOSE", ok, `minAmountOut ${it.minAmountOut} vs oracle floor ${floor} (${m.maxSlippageBps} bps)`);
        }
      }
    }
    const now = Math.floor(Date.now() / 1000);
    add(Reason.EXPIRED, "EXPIRED", it.deadline >= now, it.deadline >= now ? `deadline in ${it.deadline - now}s` : "deadline passed");
  }

  let q: CheckResult["quote"];
  if (isSwap && answer > 0n) {
    const implied = impliedOut(it.tokenIn, it.tokenOut, it.amountIn, answer);
    const out = implied > 0n ? await quoteP : null;
    if (implied > 0n && out !== null) {
      const driftBps = Number(((out - implied) * 10_000n) / implied); // negative = pool pays less than the oracle
      q = { amountOut: out.toString(), impliedOut: implied.toString(), driftBps };
      const adverse = -driftBps;
      const ok = adverse <= m.maxDriftBps;
      add(Reason.POOL_DRIFT, "POOL_DRIFT", ok, `SaucerSwap quote ${out} vs oracle-implied ${implied} (${driftBps} bps; max adverse ${m.maxDriftBps})`);
      if (driftBps > m.maxDriftBps) signals.push(`pool pays ${(driftBps / 100).toFixed(0)}% MORE than the oracle: thin or mispriced testnet pool`);
    } else if (implied > 0n) {
      // No quote (no such pool, wrong fee tier, or the quoter call failed): we cannot say the pool can fill this, so deny.
      add(Reason.POOL_DRIFT, "POOL_DRIFT", false, `no pool quote available for fee tier ${it.poolFee}; refusing to rule a swap we cannot price`);
    }
  }

  // Second price source, bought only when it can change the outcome: everything else already passes.
  let secondPrice: SecondPrice | null | undefined;
  if (isSwap && oracle && deps.secondPrice && checks.every((c) => c.ok)) {
    secondPrice = await deps.secondPrice().catch(() => null);
    if (secondPrice) {
      const bps = Math.round((Math.abs(secondPrice.price - oracle.price) / oracle.price) * 10_000);
      const where = secondPrice.source + (secondPrice.cached ? ", cached" : "");
      add(
        Reason.FEED_INVALID,
        "ORACLE_DIVERGENCE",
        bps <= MAX_ORACLE_DIVERGENCE_BPS,
        "Chainlink " + oracle.price + " USD vs paid feed " + secondPrice.price + " USD (" + where + "): " + bps + " bps apart (max " + MAX_ORACLE_DIVERGENCE_BPS + ")",
      );
    } else {
      signals.push("second price source unavailable: ruling rests on one oracle");
    }
  }

  const failing = checks.filter((c) => !c.ok).map((c) => c.code);
  const reason = failing[0] ?? Reason.OK;
  if (oracle && oracle.ageSec > m.maxOracleAge / 2) signals.push("oracle age above half the bound");
  return { granted: failing.length === 0, reason, failing, checks, oracle, quote: q, tokens, signals, source, secondPrice: secondPrice ?? undefined };
}

// ---------------------------------------------------------------------------------------------- Tachi (Bitcoin Signet)

const TACHI_URL = process.env.TACHI_RPC_URL ?? "https://rpc-signet.tachibtc.com";
const gateAbi = parseAbi([
  "function maxTransfer(address token) view returns (uint256)",
  "function targetAllowed(address target) view returns (bool)",
  "function nonce() view returns (uint256)",
]);

/** Read-only call on SatVM. Tachi has no eth_* JSON-RPC; contracts are read through POST /tachi_evmCall. */
async function tachiRead(to: string, data: string): Promise<`0x${string}`> {
  const r = await fetch(`${TACHI_URL}/tachi_evmCall`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ from: ZERO, to, data }),
  });
  const j = (await r.json()) as { return_data?: string; error?: string };
  if (!r.ok || j.error) throw new Error(`tachi_evmCall: ${j.error ?? r.status}`);
  const out = String(j.return_data ?? "");
  return (out.startsWith("0x") ? out : `0x${out}`) as `0x${string}`;
}

/**
 * Checks for an intent aimed at a NaysayerGate on Tachi: the mandate is read from the gate itself
 * (per-token cap, target allowlist, nonce). The same paid verdict then gates the transfer on Bitcoin.
 */
async function runTachiChecks(it: Intent): Promise<CheckResult> {
  const checks: Check[] = [];
  const signals: string[] = [];
  const add = (code: number, name: string, ok: boolean, detail: string) => checks.push({ code, name, ok, detail });
  if (it.memo && looksLikeInjection(it.memo)) signals.push("memo contains instruction-like text");
  const tokens: TokenMeta[] = [{ address: it.tokenIn, id: null, name: "(token on Tachi SatVM)", symbol: "?" }];
  try {
    if (it.vault === ZERO) throw new Error("a tachi:signet intent must name its NaysayerGate in `vault`");
    const [capHex, targetHex, nonceHex] = await Promise.all([
      tachiRead(it.vault, encodeFunctionData({ abi: gateAbi, functionName: "maxTransfer", args: [it.tokenIn as Address] })),
      tachiRead(it.vault, encodeFunctionData({ abi: gateAbi, functionName: "targetAllowed", args: [it.target as Address] })),
      tachiRead(it.vault, encodeFunctionData({ abi: gateAbi, functionName: "nonce" })),
    ]);
    const cap = BigInt(capHex);
    const targetOk = BigInt(targetHex) === 1n;
    const nonce = BigInt(nonceHex);
    add(Reason.TOKEN_NOT_ALLOWLISTED, "TOKEN_NOT_ALLOWLISTED", it.kind === "TRANSFER" && cap > 0n, cap > 0n ? "token is allowed by the gate" : "token has no cap on the gate (not allowed)");
    add(Reason.TARGET_NOT_ALLOWLISTED, "TARGET_NOT_ALLOWLISTED", targetOk, targetOk ? "recipient is on the gate's allowlist" : `recipient ${it.target} is not on the gate's allowlist`);
    const capOk = it.amountIn > 0n && it.amountIn <= cap;
    add(Reason.OVER_TRADE_CAP, "OVER_TRADE_CAP", capOk, `amount ${it.amountIn} vs gate cap ${cap}`);
    const now = Math.floor(Date.now() / 1000);
    add(Reason.EXPIRED, "EXPIRED", it.deadline >= now, it.deadline >= now ? `deadline in ${it.deadline - now}s` : "deadline passed");
    add(Reason.BAD_NONCE, "BAD_NONCE", it.nonce === nonce, `intent nonce ${it.nonce} vs gate nonce ${nonce}`);
  } catch (e) {
    add(Reason.FEED_INVALID, "GATE_READ", false, `could not read the gate on Tachi: ${(e as Error).message.slice(0, 140)}`);
  }
  const failing = checks.filter((c) => !c.ok).map((c) => c.code);
  return { granted: failing.length === 0, reason: failing[0] ?? Reason.OK, failing, checks, tokens, signals, source: "tachi-gate" };
}
