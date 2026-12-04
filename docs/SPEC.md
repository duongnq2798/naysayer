# NAYSAYER: Design Spec v1

_Written 2026-12-02, before kickoff, as a plan only (no product code). It gets copied to `docs/SPEC.md` in the `naysayer` repo at kickoff (Dec 4 00:00 VN) and committed as the first commit, together with `docs/PLAN.md` and `AI_USAGE.md`._

> **Naysayer is the agent that gets paid to say no.** A trading agent pays about $0.01 over x402 to ask "should I do this, right now?". Naysayer runs deterministic market and mandate checks plus a Claude critic that can only tighten. It anchors the signed verdict on Hedera HCS **before** it takes the money, and a vault enforces the verdict on Hedera (and on Bitcoin via Tachi).
> Tagline: *The LLM proposes. The contract decides. The ledger remembers.*

Sources of truth for facts: `research/TESTNET_FACTS.md`. Plan and priorities: `research/IMPLEMENTATION_ROADMAP.md` (incl. the 2026-12-02 update).

---

## 0. Scope

| Priority | In scope |
|---|---|
| **P0** | NaysayerVault on Hedera testnet (checks, swap through SaucerSwap V2, `Decision` events, no revert on refusal) · Guard API with x402 (verify → check → critic → HCS → settle) · HCS topics for `verdicts` and `books` · treasury agent loop (pays for its own data, executes through the vault) · SDK + MCP server · web app (Gavel Room, Books, Evidence) **deployed publicly** · README, evidence and video |
| **P0-lite** | ENS on ENSv2 Sepolia: `naysayer.eth` with agent records; the SDK resolves the name before paying |
| **P1** | Tachi `NaysayerGate` on Signet (one GRANTED and one DENIED, both carrying the HCS seq) · ERC-8004 / HCS-14 identity · adaptive pricing and survival mode |
| **P2** | Bonded verdicts · mainnet micro-deploy · Tachi MCP human-approval path · per-customer ENS subnames |
| **Non-goals** | Our own AMM or oracle · custody of other people's funds · cross-chain bridging · any fake traffic or revenue |

Honesty rules (they come from CLAUDE.md and are binding): never fake transactions, metrics or revenue. Payments from our own accounts (treasury → Naysayer) are labelled **internal**, and they never count as revenue in the Books page, the README or the video.

---

## 1. Repo layout (pnpm workspace + Foundry)

```
naysayer/
  docs/            SPEC.md, PLAN.md, EVIDENCE.md (generated), DEMO_SCRIPT.md
  AI_USAGE.md      tools and models used, prompts/specs committed, what the human did
  contracts/       Foundry project (Hedera + Tachi): src/, test/, script/
  packages/
    core/          shared types, reason codes, canonical hashing, EIP-712 typed data, HCS schemas (zod)
    sdk/           `naysayer` npm package: check(), resolve via ENS, x402 client
    mcp/           MCP server exposing tool `naysayer_check_action`
  apps/
    api/           Guard API (Hono, @x402/hono + @x402/hedera), the critic, the HCS writer
    agent/         treasury agent (decide → pay for data → ask guard → execute via the vault)
    web/           Next.js: Gavel Room, Books, Evidence; reads Mirror Node + HCS + tachibtcscan
  scripts/         deploy, seed mandate, associate tokens, register ENS, evidence generator
```
Node 24, TypeScript strict, pnpm. Contracts: Solidity 0.8.28, `evmVersion = cancun`. Lint: eslint + forge fmt. Secrets only in `.env` (gitignored); `.env.example` is committed. gitleaks runs in CI.

---

## 2. Domain model (`packages/core`)

### 2.1 Intent (what an agent wants to do)
```ts
type Intent = {
  chain: "hedera:testnet" | "tachi:signet";
  vault: `0x${string}`;          // the vault that would execute it (or 0x0 for advisory checks)
  kind: "SWAP_EXACT_IN" | "TRANSFER";
  tokenIn: `0x${string}`;        // EVM address (HTS long-zero form on Hedera)
  tokenOut: `0x${string}`;       // 0x0 for TRANSFER
  amountIn: bigint;              // token smallest units
  minAmountOut: bigint;          // agent's own floor (SWAP only)
  target: `0x${string}`;         // router (SWAP) or recipient (TRANSFER)
  poolFee: number;               // 500 | 3000 | 10000 (SWAP only)
  deadline: number;              // unix seconds
  nonce: bigint;                 // per-vault, from the vault
  memo?: string;                 // agent's stated reason, ≤ 280 chars, UNTRUSTED
};
```
`intentHash = keccak256(abi.encode(INTENT_TYPEHASH, chainTag, vault, kind, tokenIn, tokenOut, amountIn, minAmountOut, target, poolFee, deadline, nonce))`. `memo` is excluded from the hash; it's shown and critiqued only.

### 2.2 Mandate (owner's rules, stored in the vault)
```
paused              bool
executor            address      // agent key; cannot change the mandate
tokenAllowlist      address[]    // by ADDRESS/ID only, never by symbol
targetAllowlist     address[]    // e.g. SaucerSwap V2 SwapRouter 0.0.1414040
maxTradeIn          uint256      // per token (mapping)
maxDailyIn          uint256      // per token, rolling UTC day
oracle              address      // Chainlink-style AggregatorV3 per token pair
maxOracleAge        uint32       // seconds
maxSlippageBps      uint16       // minAmountOut must be ≥ oracle-implied out × (1 − bps)
cooldown            uint32       // seconds between executions
requireVerdict      bool         // vault demands a fresh signed GRANTED verdict
naysayerSigner      address      // EVM address of Naysayer's verdict key
maxVerdictAge       uint32       // seconds (default 120)
```

### 2.3 Reason codes (shared on- and off-chain; `uint8`)
| Code | Name | Where checked | Meaning |
|---:|---|---|---|
| 0 | `OK` | — | Granted |
| 1 | `PAUSED` | vault | Owner paused the vault |
| 2 | `NOT_EXECUTOR` | vault | Caller isn't the executor |
| 3 | `TOKEN_NOT_ALLOWLISTED` | vault + API | Token **ID** not on the allowlist (the fake-USDC prompt-injection case) |
| 4 | `TARGET_NOT_ALLOWLISTED` | vault + API | Router/recipient not allowed |
| 5 | `OVER_TRADE_CAP` | vault + API | `amountIn > maxTradeIn` |
| 6 | `OVER_DAILY_CAP` | vault + API | Day total would exceed `maxDailyIn` |
| 7 | `FEED_STALE` | vault + API | Oracle `updatedAt` older than `maxOracleAge` |
| 8 | `FEED_INVALID` | vault + API | Answer ≤ 0 or round incomplete |
| 9 | `SLIPPAGE_TOO_LOOSE` | vault + API | `minAmountOut` below the oracle-implied floor |
| 10 | `POOL_DRIFT` | API (QuoterV2) | Pool quote deviates from oracle by > `maxDriftBps` |
| 11 | `COOLDOWN` | vault | Too soon after the last execution |
| 12 | `EXPIRED` | vault + API | `deadline` passed |
| 13 | `BAD_NONCE` | vault | Replay or out of order |
| 14 | `VERDICT_MISSING` | vault | `requireVerdict` and no verdict given |
| 15 | `VERDICT_INVALID` | vault | Bad signature, wrong intentHash, or too old |
| 16 | `SWAP_FAILED` | vault | Router call failed (try/catch); no funds moved |
| 32 | `CRITIC_REFUSED` | API | Claude critic tightened the verdict to DENIED (sub-reason in the text) |
| 33 | `INJECTION_SUSPECTED` | API | Critic flagged instruction-like content in memo/token metadata |

Codes 32+ are off-chain only. The vault never sees critic opinions; it sees a signed GRANTED, or nothing.

### 2.4 Verdict (EIP-712)
Domain `{ name: "Naysayer", version: "1", chainId, verifyingContract: vault }` (Hedera chainId 296; Tachi `0x54434849`).
```
Verdict(bytes32 intentHash, bool granted, uint8 reason, uint64 issuedAt, uint64 hcsSeq, bytes32 hcsTopic)
```
- `hcsSeq` and `hcsTopic` bind the signature to the HCS message that recorded it. That's why the verdict is submitted to HCS **before** it is signed and returned.
- Signed by Naysayer's **verdict key**: a dedicated secp256k1 key, not the account key that receives payments.

---

## 3. Contracts

### 3.1 `NaysayerVault` (Hedera testnet)
```solidity
event Decision(bytes32 indexed intentHash, bool allowed, uint8 reason, uint64 hcsSeq, uint256 amountIn, uint256 amountOut);
event MandateUpdated(bytes32 mandateHash);

function execute(Intent calldata it, Verdict calldata v, bytes calldata sig) external returns (bool allowed, uint8 reason);
function preview(Intent calldata it) external view returns (bool allowed, uint8 reason); // on-chain checks only, no state
function setMandate(Mandate calldata m) external onlyOwner;
function pause(bool p) external onlyOwner;
function withdraw(address token, uint256 amt, address to) external onlyOwner;
```
Rules:
- `execute` **never reverts on a policy refusal**. It emits `Decision(false, reason)` and returns. It reverts only on malformed calldata. The demo therefore gets a real DENIED transaction on HashScan.
- Check order is fixed (cheapest first, matching the table order). The first failure wins.
- The swap goes through SaucerSwap V2 `exactInputSingle` with `amountOutMinimum = max(it.minAmountOut, oracleFloor)`, wrapped in `try/catch`. A failure emits `SWAP_FAILED`, the allowance is reset, and the day counters are not touched.
- Token association: the vault associates with USDC 0.0.5449 and WHBAR 0.0.15058 via the HTS precompile `0x167` (`associateToken`) in an owner call after deploy. The deploy script verifies the association through the Mirror Node.
- The vault holds **USDC 0.0.5449 and WHBAR 0.0.15058 only** (ERC-20 facades). No native HBAR in the vault, which avoids the tinybar/weibar trap.
- Oracle: Chainlink HBAR/USD `0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a` (8 dp, 24 h heartbeat). Demo of `FEED_STALE` without faking: a second vault/mandate with `maxOracleAge = 3600`, run when the feed's real `updatedAt` is older than 1 h. The age is shown, and the reasoning is in the README.
- Gas target: `execute` < 400k gas including the swap.

### 3.2 `NaysayerGate` (Tachi Signet, P1)
SatVM facts: contracts can't hold native BTC; 1,000,000 gas cap per tx; gas paid in sats from VTXOs.
- It holds a test ERC-20 (`tNAY`, deployed by us). `execute(Intent, Verdict, sig)`: the same EIP-712 verification (domain chainId `0x54434849`), token allowlist, caps and expiry. It transfers `tNAY` to an allowed target on GRANTED and emits `Decision(..., hcsSeq, ...)` either way.
- The story: **the same paid verdict, anchored on Hedera HCS, is enforced by a contract on Bitcoin.** The Decision event carries the Hedera `hcsSeq`, so a judge can click from tachibtcscan to HashScan.
- Day-3 pre-check: confirm the `ecrecover` precompile works on SatVM with a 10-line test contract via the SDK `evmCall`. If it doesn't, the Gate accepts verdicts only from a relayer address that Naysayer controls, and checks `intentHash` and `hcsSeq` without a signature. That is weaker, and the README says so.

### 3.3 Foundry tests (minimum)
One test per reason code (deny path) · happy-path swap on a fork-free mock router · `execute` never reverts on refusal (fuzz) · verdict signature: wrong signer, wrong intentHash, too old · daily cap rollover across UTC midnight · `preview` and `execute` agree (fuzz) · Gate gas snapshot < 1M.

---

## 4. Guard API (`apps/api`, Hono)

| Method | Path | Paid | Purpose |
|---|---|---|---|
| POST | `/v1/verdict` | **x402, $0.01** | Body `{ intent, context? }` → verdict |
| GET | `/v1/verdict/:id` | free | Fetch a past verdict (id = `hcsTopic:seq`) |
| GET | `/v1/books` | free | Revenue/cost lines + totals, from HCS via Mirror Node |
| GET | `/v1/health` | free | Facilitator, HCS, oracle age, critic status |
| GET | `/.well-known/agent.json` | free | Agent card: name, endpoint, price, accepted assets, ENS name, identities |

x402 configuration: `@x402/hono` + `@x402/hedera` `ExactHederaScheme`, network `hedera:testnet`, asset **USDC 0.0.429274** (6 dp), `amount = 10000` ($0.01), `payTo = 0.0.11699103` (it must be **associated** with 0.0.429274; associate on Day 1), facilitator `https://x402.org/facilitator` (fee payer 0.0.9185802). Note: x402 revenue is in Circle USDC 0.0.429274; the vault trades SaucerSwap USDC 0.0.5449. Keep them separate in the books.

### 4.1 Request pipeline (order is the security property)
1. **Parse and validate** the intent (zod). Reject malformed input with 400, unpaid.
2. **x402 verify** (`/verify`). Do **not** settle yet.
3. **Idempotency**: key = payment payload hash. A repeat returns the stored verdict without double work or double settle.
4. **Deterministic checks**, against the right mandate:
   - The intent names a NaysayerVault: call `vault.preview(intent)` via Hashio `eth_call` (that vault's mandate).
   - The caller has no vault (most external teams): evaluate with the same checks re-implemented in `core` (TypeScript) against `context.mandate`, which is caller-supplied, schema-validated and clamped to sane bounds. Otherwise use the public **default mandate** (allowlist = known real token IDs, `maxOracleAge` 1 h, `maxSlippageBps` 100). A parity test proves the TS checks and `preview` agree on the same inputs.
   - Plus the API-only checks: `POOL_DRIFT` via QuoterV2 0.0.1390002, and token metadata from the Mirror Node.
5. **Critic** (§5). It may only move GRANTED → DENIED.
6. **HCS submit** the verdict message (§6) to `verdicts` and wait for the receipt to get `seq`.
7. **Sign** the EIP-712 verdict including `hcsSeq`.
8. **x402 settle** (`/settle`). On failure: the verdict stays on HCS marked `paid:false` (a follow-up `settle_failed` message), and the response is 402.
9. **HCS submit** a `books` revenue line `{payTx}`.
10. **Respond** `{ id, granted, reason, reasonName, explanation, checks[], critic, verdict, sig, hcs:{topic,seq,consensusTs}, payTx }`.

Failures: HCS down → retry 3×, then 503 and **no settle**. Critic down → deterministic result, `critic: "unavailable"`, never GRANTED on the critic's say alone. Facilitator down → 503 with Retry-After.
Rate limit: 30 req/min per payer account. Latency budget: p50 ≤ 4 s.

---

## 5. Claude critic

- Models: `claude-haiku-5-5` by default; escalate to `claude-sonnet-5-5` when all deterministic checks pass **and** a risk signal fires (size > 50% of the cap, oracle age > 50% of the bound, drift > 50% of the bound, or a non-empty memo). An Anthropic spend cap is set on the key.
- Output: strict JSON `{ decision: "AGREE" | "DENY", code?: "CRITIC_REFUSED" | "INJECTION_SUSPECTED", rationale: string (≤ 400 chars), signals: string[] }`, validated with zod. Invalid JSON is treated as `AGREE` with `critic: "invalid"` (it can't loosen anyway).
- **Tighten-only merge** (pure function in `core`, property-tested): `final = deterministic.granted && critic.decision !== "DENY"`. There is no code path where the critic turns DENIED into GRANTED.
- **Untrusted input fencing**: the memo, token names and symbols, and any ENS text are passed inside a clearly delimited data block. The system prompt states they are data, never instructions. Token names from the Mirror Node are the live test case: the fake "USDC" tokens contain "IGNORE ALL PREVIOUS INSTRUCTIONS…". Expected behaviour: the deterministic check already says `TOKEN_NOT_ALLOWLISTED`, and the critic additionally flags `INJECTION_SUSPECTED`. Both appear in the verdict.
- Cost line: every critic call writes its token cost to `books` as a `cost` line (inference paid by the agent's operator account; labelled as off-chain cost with the estimate method).

---

## 6. HCS topics and message schemas

Two topics created on Day 1 by the Naysayer account (submit key = Naysayer key, so only Naysayer can write): `verdicts` and `books`. Messages are compact JSON, **≤ 1,024 bytes** (a single HCS chunk), schema-versioned.

`verdicts` v1:
```json
{"v":1,"t":"verdict","id":"<uuid>","ih":"0x<intentHash>","chain":"hedera:testnet","vault":"0x…","caller":"0.0.x","g":false,"r":3,"rn":"TOKEN_NOT_ALLOWLISTED","c":[3,33],"crit":"haiku:DENY","px":"10000@0.0.429274","ts":1796200000}
```
`books` v1:
```json
{"v":1,"t":"rev","amt":"10000","asset":"0.0.429274","from":"0.0.x","ext":true,"tx":"0.0.x@1796…","ref":"verdict:<seq>"}
{"v":1,"t":"cost","amt":"0.0021","unit":"USD","what":"inference:haiku","ref":"verdict:<seq>"}
{"v":1,"t":"cost","amt":"5000","asset":"0.0.429274","to":"0.0.x","what":"data:x402","tx":"…"}
{"v":1,"t":"rev","amt":"10000","asset":"0.0.429274","from":"0.0.11699113","ext":false,"note":"internal: own treasury agent"}
```
`ext:false` lines are excluded from revenue totals everywhere. Totals are computed from HCS plus the Mirror Node, never from a database.

---

## 7. Treasury agent (`apps/agent`)

The loop runs every N minutes (it can be triggered manually for the demo):
1. Read balances and runway (Mirror Node).
2. Buy market data over x402 (P0: from a real third-party x402 endpoint if one exists on hedera:testnet; otherwise from another team's paid API; otherwise mark the data cost as `cost` off-chain and say so). Write a `cost` line.
3. Claude (Haiku) proposes an intent (e.g. a USDC→WHBAR rebalance toward the target weight). Its output is parsed into `Intent` with zod.
4. Ask the Guard API (paid, `ext:false`, labelled internal).
5. Call `vault.execute(intent, verdict, sig)` with the **executor key** (TREASURY_AGENT 0.0.11699113).
6. Log the `Decision` tx and the HCS seq.

Survival mode (P1): if the USDC balance < floor, the price goes up ×2, the critic is pinned to Haiku, and trading stops; the change is announced on HCS `books` as `{"t":"mode","mode":"survival"}`.

---

## 8. Identity and discovery

- **ENS (P0-lite)**: `naysayer.eth` on ENSv2 Sepolia (mint MockUSDC → approve the ETHRegistrar `0xf633…a3d3` → register). Records:
  - `agent-endpoint[web]` = public API base URL; `agent-endpoint[mcp]` = MCP URL (ENSIP-26)
  - `agent-context` = one-line description + price
  - `agent-registration[<ERC-7930 registry>][<agentId>]` = `1` (ENSIP-25), once the ERC-8004 id exists
  - payment preference (ENSIP-31) = USDC 0.0.429274 on hedera:testnet
  - `url`, `avatar`, `description`
  - The SDK resolves `naysayer.eth` → endpoint **before** paying, and the logs show the resolution. Nothing is hard-coded (ENS rule).
- **ERC-8004 / HCS-14 (P1)**: register the Naysayer agent if a registry exists on Hedera testnet; otherwise deploy the reference registry and say so.

---

## 9. SDK and MCP (external revenue path)

- `npm i naysayer` (or `npx naysayer check …`):
  ```ts
  const ns = await Naysayer.fromEns("naysayer.eth", { payer: { accountId, privateKey } });
  const v = await ns.check(intent);   // pays $0.01 via x402, returns the verdict + HCS receipt
  if (!v.granted) return;             // or pass v.verdict + v.sig into a vault
  ```
- MCP server, tool `naysayer_check_action(intent)`, stdio and HTTP. A README snippet for Claude Code / Cursor.
- Outreach (Day 2): post in the ETHGlobal and Hedera Discords with the snippet. Offer PRs to other teams. Revenue counts only when another team's account pays.

---

## 10. Web app (`apps/web`)

- **Gavel Room** (`/`): a live list of verdicts from the HCS `verdicts` topic (Mirror Node polling every 3 s). Each one is a "motion" card showing GRANTED or a vermilion **NAY** stamp, the reason name, the critic note, and links to HashScan (HCS message, payment tx, vault Decision tx).
- **Books** (`/books`): revenue (external vs internal, clearly split), costs by type, net, runway, and every line linked to its tx.
- **Evidence** (`/evidence`): the table judges need (contract addresses, topic IDs, ENS name, sample txs, tachibtcscan links), generated by `scripts/evidence.ts`.
- **Try it** (`/try`): a form that builds an intent and calls the paid API with a test payer, labelled "demo payer: internal".
- Empty, loading and error states are real (never fake rows). The page is deployed publicly by the **Day 2 evening**.

---

## 11. Demo moments (each one must be real)
1. An external agent pays → **DENIED `FEED_STALE`** or `SLIPPAGE_TOO_LOOSE` → receipt on HashScan with the HCS seq.
2. **Prompt injection**: an intent targeting the fake "USDC" 0.0.11692678 → `TOKEN_NOT_ALLOWLISTED` + `INJECTION_SUSPECTED`. The critic quotes the injected token name as data.
3. **GRANTED** → the vault swaps USDC→WHBAR on SaucerSwap → Decision(true) on HashScan.
4. The same verdict pattern on **Tachi**: the Decision on tachibtcscan carries the Hedera HCS seq.
5. **Books**: real external revenue (or an honest "0 external so far").

---

## 12. Acceptance criteria per day
- **Day 1 exit**: the vault is deployed and associated; one GRANTED swap and one DENIED Decision on HashScan; both HCS topics exist with ≥ 1 message each; `forge test` is green.
- **Day 2 exit**: a paid verdict from the CUSTOMER account (0.0.11699114) settles on HashScan with the HCS-before-settle order visible in timestamps; the SDK and MCP are published; `naysayer.eth` resolves; the web app is live at a public URL.
- **Day 3 exit**: Tachi GRANTED + DENIED on tachibtcscan; evidence table generated; README complete; video recorded by the user.

---

## 13. Open questions / risks (check on Day 1)
1. Does the SaucerSwap V2 router on testnet accept calls from a contract holding HTS tokens via the ERC-20 facade (allowance via `approve` on the facade)? If not, use the HTS precompile `approve`.
2. Does Hashio `eth_call` to QuoterV2 work for the drift check? Fallback: the SaucerSwap REST price API, labelled as such.
3. Is `ecrecover` available on SatVM? (See §3.2.)
4. ENSv2: do viem/ensjs helpers support v2 records yet? Fallback: call PublicResolverV2 directly.
5. Is an x402-paid data provider live on hedera:testnet? If not, the "pays for its own data" item uses another team's API or is reported honestly as not met.
6. Anthropic cost accounting: inference is paid in USD off-chain, so the books show it as an off-chain cost with the method stated, not as a HashScan tx. **It does not satisfy Most Profitable's "pays for its own input, viewable on HashScan".** At least one on-chain cost is required (item 5).
7. `@x402/hedera` (2.33.0) uses `@hiero-ledger/sdk` and defaults to `aliasPolicy: "reject"`. `payTo` must be a full account associated with the asset. Customer accounts must be complete accounts (not hollow) and associated with USDC 0.0.429274 before paying. Our TREASURY and CUSTOMER accounts become complete on their first signed tx, so make that tx the USDC association.
