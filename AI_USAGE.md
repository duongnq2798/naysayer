# AI usage

ETHGlobal asks every team to say how AI was used. This file is kept up to date during the event.

## Tools and models
- **Claude Code** (Anthropic; Claude Opus 5.5, then Claude Fable 5.2) as the main implementer, under the direction of the human team member.
- **Claude (Haiku 5.5 / Sonnet 5.5) inside the product**: the "critic" in the Guard API. It can only tighten a verdict (GRANTED → DENIED), never loosen one. See `docs/SPEC.md` §5.

## What was written before the event
Only plans and research: `docs/SPEC.md` (design spec) and `docs/PLAN.md` (roadmap). They were written with Claude before kickoff and committed unchanged as the first commit. No product code, design or brand existed before kickoff (Dec 3 17:00 UTC), and nothing was reused from earlier projects.

## What the human did
- Chose the idea, the scope, the partner prizes and the trade-offs.
- Created and funded the testnet accounts (Hedera faucet, Signet faucet, Sepolia), staked, and handled every legal checkbox.
- Reviews the code and the on-chain results, records and narrates the demo video (no AI voice), and answers judges' questions.

## What the AI did during the event
Claude Code wrote nearly all of the code in this repository: the contracts and their Foundry tests, the guard pipeline, the API, the SDK and MCP server, the treasury agent, the web app, the deployment scripts and these documents. It also ran the testnet scripts (after the builder granted a specific permission rule), deployed to Vercel, and debugged the failures recorded in `qa/TEST_REPORT.md`.

The model changed during the build: the first part of Dec 4 used Claude Opus 5.5, the rest Claude Fable 5.2. Commit trailers say which.

What the AI was not allowed to do, and did not do: move real funds, enter secrets into outside services, create accounts, solve captchas, or submit the project. Those steps were done by the builder (see `docs/HUMAN_CONTRIBUTIONS.md`).

## Dec 6 additions
Claude Code wrote `AgentFleetResolver` and its tests, `scripts/18-ens-fleet.ts`, the fleet section of the Integrate page and the `/cases` page, and ran the Sepolia and Hedera testnet transactions for them. The builder asked for each of these and decided what to ship.

## Prompts and specs
The specs Claude Code worked from are in `docs/` (`SPEC.md`, `PLAN.md`). The builder's instructions were given in conversation; the decisions that came out of them are listed in `docs/HUMAN_CONTRIBUTIONS.md`. Commit messages say when a commit was AI-assisted (`Co-Authored-By: Claude`).

## Honesty rules we hold ourselves to
- No fake transactions, metrics or revenue. Payments from our own accounts are labelled **internal** and never counted as revenue.
- Every number in the UI comes from Hedera (Mirror Node / HCS) or from a linked transaction.
