# AI usage

ETHGlobal asks every team to say how AI was used. This file is kept up to date during the event.

## Tools and models
- **Claude Code** (Anthropic, Claude Opus 5.5) as a pair programmer: it writes most of the code, the Foundry tests and the scripts, under the direction of the human team member.
- **Claude (Haiku 5.5 / Sonnet 5.5) inside the product**: the "critic" in the Guard API. It can only tighten a verdict (GRANTED → DENIED), never loosen one. See `docs/SPEC.md` §5.

## What was written before the event
Only plans and research: `docs/SPEC.md` (design spec) and `docs/PLAN.md` (roadmap). They were written with Claude before kickoff and committed unchanged as the first commit. No product code, design or brand existed before kickoff (Dec 3 17:00 UTC), and nothing was reused from earlier projects.

## What the human did
- Chose the idea, the scope, the partner prizes and the trade-offs.
- Created and funded the testnet accounts (Hedera faucet, Signet faucet, Sepolia), staked, and handled every legal checkbox.
- Reviews the code and the on-chain results, records and narrates the demo video (no AI voice), and answers judges' questions.

## Prompts and specs
The specs Claude Code worked from are in `docs/`. Commit messages say when a commit was AI-assisted (`Co-Authored-By: Claude`).

## Honesty rules we hold ourselves to
- No fake transactions, metrics or revenue. Payments from our own accounts are labelled **internal** and never counted as revenue.
- Every number in the UI comes from Hedera (Mirror Node / HCS) or from a linked transaction.
