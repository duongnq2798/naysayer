# Test report

Date: 2026-12-04. Every result below comes from a command that was actually run, or a transaction that is on a public ledger. Anything not tested is listed at the end.

## 1. Automated tests (run locally, all green)

| Suite | Command | Result |
|---|---|---|
| `NaysayerVault` (Hedera vault) | `cd contracts && forge test` | 23 passed |
| `NaysayerBond` (bond + vault hook) | same | 7 passed |
| `NaysayerGate` (Tachi gate) | same | 4 passed |
| `AgentRecordsResolver` (ENS) | same | 3 passed |
| `@naysayer/core` | `pnpm --filter @naysayer/core test` | 3 passed |
| `@naysayer/guard` | `pnpm --filter @naysayer/guard test` | 4 passed |
| TypeScript typecheck | `tsc --noEmit` in all 8 packages | no errors |

Total: **41 contract tests and 7 TypeScript tests, 0 failures.**

What the contract tests cover:
- **One test per refusal reason** in the vault: paused, not executor, token not allowlisted (the fake-USDC case), target not allowlisted, over trade cap, over daily cap with rollover at UTC midnight, feed stale, feed invalid (zero answer and a reverting feed), slippage too loose, cooldown, expired, replay (bad nonce), verdict missing, verdict invalid (wrong signer, wrong intent, too old), swap failed (router reverts: no funds move, allowance reset, nonce not consumed).
- A signed **DENIED verdict is enforced with its own reason** on chain.
- Happy paths: granted swap, granted transfer, no-verdict mode.
- **Fuzz property (256 runs):** `execute` never reverts on a policy refusal, and it agrees with `preview`.
- Gate: granted transfer, denied verdict enforced, wrong signer, over cap, bad target, replay.
- Resolver: owner writes, anyone reads, non-owner cannot write, ERC-165 interfaces.

What the TypeScript tests cover:
- **Tighten-only merge:** exhaustive over inputs plus 5,000 random cases. Granted implies the deterministic checks granted, the critic did not deny, and the injection heuristic did not fire.
- The injection heuristic catches the **exact live names** of the two fake USDC tokens on SaucerSwap testnet, and does not fire on "USD Coin" or "Wrapped Hbar".
- Oracle-implied output matches the vault's formula.
- Pinned token and contract addresses match their Hedera IDs; the memo is not part of the intent hash.

Gas (Foundry report): vault `execute` median 47,542, max 200,547 with mock tokens. On Hedera a granted swap through SaucerSwap used 983,486 gas (HTS calls are expensive).

### Smoke test of the public deployment
`pnpm smoke` (`scripts/smoke.ts`) checks the live API and web app in one run: health, the agent card and ERC-8004 registration file, the 402 challenge (price and bazaar extension), 400 on malformed input, the demo endpoint's preset guard, one free demo ruling that must be denied for the fake USDC and then be found on the Mirror Node, the Blocky402 directory listing, nine web routes, and live ENS resolution. Last run 2026-12-05: **17 of 17 passed** (ruling 28).

## 2. End-to-end tests on live testnets

Each row is a real transaction; links are in [`docs/EVIDENCE.md`](../docs/EVIDENCE.md).

| # | Scenario | Result |
|---|---|---|
| 1 | Vault refuses a swap into fake "USDC" 0.0.11692678 | `Decision(false, TOKEN_NOT_ALLOWLISTED)`, transaction succeeded (no revert). HCS seq 2 |
| 2 | Vault executes a granted swap, verifying the signature on chain | 2 WHBAR → 4.585080 USDC. HCS seq 3 |
| 3 | Paid ruling over x402, local API | 3 rulings (seq 4–6). HCS consensus precedes payment consensus by ~2 s in all three |
| 4 | Critic tightens an all-pass trade | DENIED `CRITIC_REFUSED`. HCS seq 6 |
| 5 | MCP client calls `naysayer_check_action` | DENIED, SDK verified the EIP-712 signature. HCS seq 7 |
| 6 | Treasury agent, one autonomous cycle | Proposed USDC→WHBAR, denied `POOL_DRIFT`, did not trade. HCS seq 8 |
| 7 | Critic agrees with a granted trade | GRANTED. HCS seq 9 |
| 8 | Paid ruling through the **public** API | DENIED, 7.9 s. HCS seq 10 |
| 9 | Agent discovers Naysayer through `naysayer.eth`, signer pinned from ENS | Paid, denied `POOL_DRIFT`. HCS seq 11 |
| 10 | Web app receives a live ruling | New row, stamp, eye blink and weight classes appeared for seq 12 (checked in the page's DOM) |
| 11 | Tachi: granted transfer enforced on Bitcoin Signet | `Decision(true)`, hcsSeq 13; payee balance 5 tNAY |
| 12 | Tachi: denied transfer enforced on Bitcoin Signet | `Decision(false, TARGET_NOT_ALLOWLISTED)`, hcsSeq 14 |

| 13 | "File a motion" on the public site, three presets | fake-USDC DENIED, broken pool DENIED, fair trade GRANTED. HCS seq 16–19 |
| 14 | `npm i naysayer naysayer-mcp` in a clean folder | Paid check via `naysayer.eth`: DENIED, signature valid, HCS seq 20. MCP server from npm answered `initialize` and listed `naysayer_check_action` |

| 15 | The AI treasury agent decides and executes a swap itself | 2 WHBAR → 4.044215 USDC. HCS seq 21 |
| 16 | Reasoning on the ledger + per-ruling page | Seq 22 carries the critic's rationale (660 bytes); `/ruling/22` and its share card render from the ledger |
| 17 | Bond payout | Ruling 24 granted, swap failed, 0.05 USDC paid from the bond to the agent in the same transaction; books seq 33 |
| 18 | Vault-balance check after the fix | Read-only probe: a 5 USDC swap against a vault holding 4.23 USDC fails `VAULT_BALANCE` |

| 19 | Naysayer buys a second price over x402 from a third party | Ruling 26 (granted): paid 0.005 USDC, Chainlink vs feed 16 bps apart, cost line on books seq 35 |
| 20 | ERC-8004 identity + ENSIP-25 | Registered as agentId 265 on Hedera testnet; `tokenURI` returns our registration file; the ENS record resolves to "1" |

| 21 | Listed in the Blocky402 x402 directory; payment through the new facilitator | Paid ruling seq 27 in 5.1 s, HCS before payment; the endpoint appears in `/discovery/resources` |

### Web quality (Lighthouse, mobile profile, one run each against the public site, 2026-12-05)
| Page | Performance | Accessibility | Best practices | SEO | CLS |
|---|---:|---:|---:|---:|---:|
| `/` | 90 | 100 | 100 | 100 | 0 |
| `/docs` | 97 | 100 | 100 | 100 | 0 |
| `/books` | 97 | 100 | 100 | 100 | 0 |
| `/ruling/22` | 96 | 100 | 100 | 100 | 0 |

Home page: LCP 1.4 s, total blocking time 370 ms. Single runs on a busy laptop, not a median of three; `/evidence` and `/integrate` were not measured.

## 3. Negative tests against the public API

Run with curl against `https://naysayer-api.vercel.app/v1/verdict`:

| Request | Expected | Got |
|---|---|---|
| Valid intent, no payment | 402 | 402 (3 of 3). One earlier attempt, seconds after a deploy, returned 502; see failures |
| Token given as a name (`"USDC"`) instead of an address | 400, unpaid | 400 |
| Forged `PAYMENT-SIGNATURE` header | 402 | 402 |
| Memo of 300 characters (limit 280) | 400 | 400 |
| Negative amount | 400 | 400 |

## 4. Failures we hit, kept on the record

- **First granted `execute` reverted** with `INSUFFICIENT_GAS` inside the HTS `approve` (the JSON-RPC relay under-estimates HTS calls). No funds moved, the nonce was not consumed, and we retried with fixed gas headroom. HCS seq 1 is that ruling.
- **Critic output rejected by our schema** (seq 9 run): a valid vote was discarded because of a null optional field. The ruling fell back to deterministic-only and said so. Schema fixed to be strict only about the decision. Not re-tested against that exact output.
- **One 502** on an unpaid request right after a deploy (cold start). Not reproduced in three retries.
- **First Tachi deposit claim rejected** ("fee below minimum"); nothing was minted; resent with a fee.

- **Ruling 23's `execute` reverted** (out of gas in the failure path: two HTS `approve` calls plus the bond transfer need about 1.7M gas, we sent 1.6M). No funds moved; retried as ruling 24 with 3.5M.
- **The web `/docs` route returned 404** on its first deploy because `.vercelignore` excluded every folder named `docs`. Fixed.

## 5. Not tested

- No load or concurrency testing. The rate limiter is in-memory and does nothing useful on serverless.
- `SETTLE_FAILED` path (facilitator fails after the ruling is anchored) has code but was never triggered.
- HCS outage path (503, no charge) was not exercised against a real outage.
- No automated browser tests (the smoke test fetches pages but does not drive a browser). The dark theme was checked by eye on the home page only. Accessibility was checked only by Lighthouse (see above), not by a manual keyboard or screen-reader pass.
- SDK CLI was typechecked but not run. The MCP server was run once, against the local API, not the public one.
- Cooldown and daily cap were tested in Foundry only, not on Hedera.
- ED25519 payer keys were not tested (all our accounts are ECDSA).
- No third party has integrated yet, so nothing is known about real-world usage.
