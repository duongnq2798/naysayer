> **DECISION UPDATE (2026-12-01):** Track is **01 Classic / Start from Scratch**; the product is renamed **NAYSAYER**, "the agent that gets paid to say no". Wherever this doc says "Maat" for the *new product*, read "Naysayer". **No Maat code, design system or brand assets may be reused** (Classic rule). Write everything from scratch after kickoff. The "Built on Hedera" (Continuity-only) prize is **not** available. See CONTINUITY_STRATEGY.md.

# Implementation Roadmap

> **UPDATE 2026-12-02 (verified facts → plan changes; details in TESTNET_FACTS.md and PRIZE_ANALYSIS.md):**
> - **Pre-hack status:** P1, P2 and P9 are done. The dashboard project entry exists. P4 is done: accounts 0.0.11699103 (Naysayer, ~102 HBAR), 0.0.11699113 (treasury), 0.0.11699114 (customer), with keys in the gitignored `.env`. P5 is done. P6: the Tachi RPC needs **no API key** for SDK `tachi_*` routes. Still needed: a few thousand signet sats. Get them from any Bitcoin Signet faucet (the user handles the captcha) to a `tb1p…` key-path address, then register the deposit as a DEPOSIT TachiTx. P7 is still open: ENS on Sepolia is now **ENSv2** (sepolia.app.ens.domains). P3 is still open (empty `naysayer` repo).
> - **D1.2/D1.3 inputs:** oracle = **Chainlink HBAR/USD** `0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a` (live, 8 dp, 24 h heartbeat). The stale Pyth feed `0xA2aa…5729` makes a real, non-faked `FEED_STALE` case. Swap via SaucerSwap V2 SwapRouter `0.0.1414040` / QuoterV2 `0.0.1390002`, pool #91 **USDC 0.0.5449 / WHBAR 0.0.15058** (fee 3000). The x402 price is still in Circle USDC 0.0.429274, which is a different token from the pool's USDC. Keep the two separate in the books.
> - **New P0 guard check, `TOKEN_NOT_ALLOWLISTED`.** Allowlist by token **ID** only, and treat token names and symbols as untrusted input. SaucerSwap testnet has fake "USDC" tokens (0.0.11692495, 0.0.11692678) whose names are prompt injections aimed at agents. This is the demo's second live DENIED: the Claude critic sees the injection and the deterministic check refuses regardless of what the critic says.
> - **Live hosted demo is mandatory** (the Finalist checklist and the ENS rules both say a video alone doesn't qualify). Move "deploy the web app" from D3.1 to **D2 evening**: a public URL with real reads, plus the Guard API reachable by other teams.
> - **ENS is pick #2 with a concrete brief** ("Best Integration of AI Agents with ENSv2"). D2.7 becomes P0-lite: `naysayer.eth` (Sepolia, v2) with `agent-endpoint[mcp]`/`[web]` (ENSIP-26), `agent-registration[…]` → ERC-8004 id (ENSIP-25), payment preferences (ENSIP-31: USDC on hedera:testnet), and the SDK resolving the name before paying. Stretch: per-customer subnames (`<agent>.naysayer.eth`) that carry the mandate hash and HCS topic, managed via ENSv2 Enhanced Access Control.
> - **Tachi (D3.2) must beat the admin's reference app.** pccayaan/AgentBazaar already shows a mandate wallet rejecting calls. Our angle: the **same paid Naysayer verdict**, signed and anchored on Hedera HCS, is checked on chain by a SatVM contract on Bitcoin. Show one GRANTED and one DENIED on tachibtcscan, carrying the HCS sequence number. Facts: SDK `@tachibtc/tachi-sdk-ts`, chain ID `0x54434849`, 1,000,000 gas per tx, gas ~1 sat per 1,000 gas, evmCall ≈ 60/min per IP. Don't copy its code.
> - **Uniswap stays the alternate** ($3k for Classic, needs FEEDBACK.md and the feedback form). It's not worth a pick over ENS.
> - Rename leftovers: D2.4's package is `naysayer` (not `@maat/guard`). S2's "old vs new" README section is a Continuity-only requirement, so drop it.

All times are **Vietnam (UTC+7)**. Hacking runs **Fri Dec 4 00:00 → Mon Dec 7 00:00 VN** (72 h). Owner is "U" (user) or "C" (Claude Code, under the user's direction). The user owns the design decisions, the narration and the Q&A (AI-usage policy).

## Before hacking (Dec 1 – Dec 3 23:59 VN): preparation only, no product code
| # | Task | Owner | Hours | Output |
|---|---|---|---|---|
| P1 | **Submit the application: Start from Scratch, project NAYSAYER** (the user ticks the legal boxes and submits) | U | 0.2 | Confirmation page; REGISTRATION_STATUS.md |
| P2 | After acceptance, **stake ETH** as ETHGlobal requires (the user does this; Claude never moves funds) | U | 0.2 | Stake confirmed |
| P3 | Create an **empty** public GitHub repo `naysayer`; push nothing until kickoff | U | 0.1 | Empty repo |
| P4 | Hedera testnet ECDSA accounts ×3, HBAR faucet, associate USDC | U | 0.5 | `.env` (never committed) |
| P5 | Verify: x402 facilitator for hedera:testnet, the USDC token ID, SaucerSwap testnet router and pool, an oracle feed | C | 2 | `research/TESTNET_FACTS.md` |
| P6 | Tachi Signet: get sats (Telegram), confirm deploy works with a hello-world | U+C | 1–2 | A tx on tachibtcscan |
| P7 | ENS Sepolia: Sepolia ETH, register a test name on v2 | U | 0.5 | Name owned |
| P8 | Ask in Discord: can one project win 2 Hedera tracks | U | 0.2 | Answers logged |
| P9 | Re-check the Uniswap and ENS briefs; make the final 3-pick decision | C | 0.3 | PRIZE_OPTIMIZATION update |
| P10 | Install hedera-skills and uniswap-ai skills; write the design spec in `docs/` (committed during the event) | C | 1 | Spec draft |

## Day 1: Fri Dec 4 (00:00–24:00 VN). Foundation, and the end-to-end path on Hedera
| # | Task | Pri | Hrs | Depends | Output | Risk |
|---|---|---|---|---|---|---|
| D1.1 | At kickoff: `git init` the new repo; commit the spec, plan and AI_USAGE.md | P0 | 0.5 | P3 | Commits | — |
| D1.2 | **From scratch:** `NaysayerVault` (execute → checks → a `Decision` event, no revert on refusal; owner/executor split) plus the `GuardLens` view: oracle staleness, drift, slippage, allowlists, caps | P0 | 7 | — | Foundry tests green | Decimals (tinybar vs 18) |
| D1.3 | `SaucerSwapAdapter` and the deploy script; deploy to Hedera testnet | P0 | 3 | P5 | HashScan contract | Pool liquidity on testnet |
| D1.4 | Treasury agent Hedera executor (viem on Hashio); first **allowed** swap and first **refused** Decision | P0 | 3 | D1.3 | 2 HashScan txs | — |
| D1.5 | HCS topics (verdicts, books) plus the writer lib | P0 | 2 | P4 | Topic IDs | — |
| **Exit check** | An agent decision is executed or refused on Hedera, and logged to HCS | | | | | |

## Day 2: Sat Dec 5. The core innovation: the paid guard economy
| # | Task | Pri | Hrs | Output |
|---|---|---|---|---|
| D2.1 | Guard API: x402 merchant (verify → check → critic → HCS → settle) | P0 | 5 | Paid verdict from a 2nd account |
| D2.2 | Claude critic with the "tighten-only" property tests | P0 | 2 | Tests |
| D2.3 | Treasury agent pays for data via x402 (client side) and writes books cost lines | P0 | 2 | Cost tx + HCS line |
| D2.4 | SDK `@maat/guard` and the MCP server; publish (npm, plus README snippet) | P0 | 3 | `npx` works |
| D2.5 | **Outreach:** post in the ETHGlobal and Hedera Discords; offer integrations to other teams | P0 | 1 (+ongoing) | External calls |
| D2.6 | Identity: HCS-14 UAID and ERC-8004 registration | P1 | 2 | IDs |
| D2.7 | ENS records (ENSIP-25/26) and SDK resolution by name | P1 | 2 | Resolves live |
| (Sat 01:00 VN) | Attend the ETHGlobal project feedback session | | | |

## Day 3: Sun Dec 6. Experience, Tachi, hardening
| # | Task | Pri | Hrs | Output |
|---|---|---|---|---|
| D3.1 | Gavel Room, Books and Evidence pages on real Mirror Node data | P0 | 6 | Deployed site |
| D3.2 | Tachi lean vault + MockAMM + test ERC-20; allowed and refused actions | P1 | 5 | 2 tachibtcscan txs |
| D3.3 | Adaptive pricing and survival mode | P1 | 2 | HCS announcement |
| D3.4 | E2E evidence script that generates the Evidence table | P0 | 2 | `EVIDENCE.md` |
| D3.5 | Optional: a mainnet micro-deploy (a few dollars) for the Profitable track | P2 | 2 | Mainnet tx |
| (Uniswap alt.) | Only if picked: `MandateHook` on Unichain Sepolia | P2 | 8 | — |

## Submission window: Sun Dec 6 18:00 → Mon Dec 7 00:00 VN (deadline 00:00, no late entries)
| # | Task | Owner | Hrs |
|---|---|---|---|
| S1 | **Scope freeze at 18:00 VN Sunday.** Bug fixes only after that | U | — |
| S2 | README: old vs new section, diff link, evidence table, economic model, AI usage | C | 1.5 |
| S3 | Record the 3:45 demo, narrated by the user, at 720p or higher | U | 2 |
| S4 | Fill in the submission: description, 3 partner picks, per-partner integration notes, feedback | U+C | 1 |
| S5 | **Submit by 22:00 VN**, a 2 h buffer. Verify on the dashboard | U | 0.2 |
| S6 | Prepare for live judging, Tue Dec 8 00:00 VN: a 4-minute demo plus Q&A drill | U | 1 |

## Cut list, in order, if behind schedule
1. Uniswap module.
2. Mainnet micro-deploy.
3. R3F scale.
4. Adaptive survival mode.
5. Tachi (drops a partner pick to 2).

**Never cut:** the Hedera vault, x402 earning, the HCS ledgers, the Gavel Room, the README and the video.
