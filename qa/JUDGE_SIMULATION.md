# Judge simulation

Date: 2026-12-04 (evening, Vietnam time). A self-review of the product as built, written to find reasons we would lose. Scores are our own estimates, not data.

## Five judges

| Judge | Score | What they would say |
|---|---:|---|
| **Technicality** | 8 / 10 | Real contracts on two chains with 30 tests and a fuzz property; x402 payments with a provable ledger-before-settlement order; EIP-712 rulings verified on Hedera and on Bitcoin Signet; ENS used as a trust anchor. Missing: idempotency, a second oracle, on-chain proof of HCS inclusion, any audit. |
| **Originality** | 7 / 10 | "Guardrails for agents" is a crowded theme. What is new is the economics and the record: the guard is a separate agent that is *paid per ruling*, anchors the ruling before taking the money, and one ruling is enforced on two chains. The live prompt-injection tokens make the problem concrete. Not new: allowlists and caps themselves. |
| **Practicality** | 6.5 / 10 | Any agent can call it in three lines, and the SDK and MCP server exist. But nobody outside the team has used it, the packages are not on npm, and it only knows one pair on a testnet. |
| **Usability (UI/UX/DX)** | 7 / 10 | The web app is clear and distinctive, every claim links to proof, and the limits are stated. But a judge cannot *do* anything on the site without a funded Hedera account: there is no way to file a motion from the page. |
| **WOW** | 7 / 10 | The NAY stamp, the tribunal emblem moving with live data, the fake-USDC injection being caught, and the Bitcoin-side event carrying the Hedera ledger number are strong moments. They need to be *seen happening*; today they are mostly rows of past events. |

Rough overall: **7.1 / 10.** Finalist-level if the demo lands; not yet a clear first place.

## The hostile competitor

1. **"It's a rules engine with an LLM bolted on."** Partly fair. Answer: the rules are the point (an LLM must not be the control), and the critic has caught things the rules allowed (seq 6). Show seq 6 and the tighten-only test.
2. **"Zero revenue. 'Gets paid to say no' is a slogan."** Fair, and the biggest hole for Hedera's *Most Profitable Agent*. Every payment is from our own accounts. Only real outside callers fix this.
3. **"Your granted swap only profited because the testnet pool is broken."** True, and we say so in the limits. We make no profit claim.
4. **"Why would an agent pay a third party instead of running the checks itself?"** Because a check the agent runs on itself leaves no record and binds nobody. A separate, paid, signed ruling can be required by a vault the agent does not control, and audited later.
5. **"The Tachi part moves a toy token."** True: SatVM contracts cannot hold native BTC yet. What it proves is the cross-chain enforcement path, including `ecrecover` on SatVM.
6. **"One key signs everything."** True. Listed first among the weaknesses in the security report.
7. **"I can't try it."** True today. This is the cheapest high-impact fix.

## The 30-second test

Can a judge say what this is after 30 seconds on the home page? Yes: the headline asks the question, the lead answers it, and the docket shows rulings with stamps. What they cannot do in the next 30 seconds is cause a ruling themselves.

## What makes it memorable

One image: **an agent pays a cent and gets a red NAY stamped on its request, and that "no" is a transaction on a public ledger before the cent has moved.**

## Weaknesses, ranked by impact per hour of work

| # | Weakness | Fix | Who |
|---|---|---|---|
| 1 | A judge cannot file a motion from the site | **Fixed Dec 4:** "File a motion" on the home page, three preset motions ruled on live and labelled as free demo rulings | done |
| 2 | No outside revenue | Publish to npm, post the three-line snippet in the event channels, offer to integrate for other teams | Builder (npm login, posting) |
| 3 | Rulings took 8–12 s | **Improved Dec 4:** reads run in parallel, the critic is skipped when a hard rule denies and there is no untrusted text, the books line is written after the response. Measured 4.3–8.6 s | done |
| 4 | Double charge on retry | Idempotency key from the payment payload | AI |
| 5 | "Pays for its own inputs" is off-chain only | Find or stand up one paid on-chain input; otherwise keep saying it honestly | Open |
| 6 | Evidence page is hand-written | Generator script from the ledger | AI |

## Questions the builder should be ready for

1. **What is autonomous here, and what stays under human control?** The treasury agent decides direction and size on its own and pays for rulings on its own. The mandate (allowlists, caps, oracle bounds, pause) is set by the owner and the agent's key cannot change it.
2. **How is a transaction authorised?** The vault runs its own checks, then requires a fresh EIP-712 ruling from Naysayer's signer for that exact intent hash, chain and vault.
3. **How are funds protected if the model is fooled?** The model can only make a ruling stricter. Token allowlists are by ID. The slippage floor comes from the oracle and is enforced on chain.
4. **Why record on HCS before taking the payment?** So the service cannot take money without leaving a public, timestamped ruling. The signature commits to the ledger sequence number.
5. **What happens when something fails?** HCS down: 503, no charge. Critic down: deterministic-only ruling, marked as such. Swap fails: no funds move, the nonce is kept, `Decision(false, SWAP_FAILED)`.
6. **Why ENS?** The name is how an agent finds the endpoint and learns which signer to trust. The SDK refuses to proceed if the endpoint's signer differs from the ENS record.
7. **Why your own ENS resolver?** The public ENSv2 resolver on Sepolia only authorises NameWrapper names; a freshly registered v2 name could not write to it.
8. **What did the AI build and what did you do?** See `AI_USAGE.md` and `docs/HUMAN_CONTRIBUTIONS.md`. Do not overstate either side.
9. **Is it profitable?** No. External revenue is zero; the books show it.
10. **What would you do next?** Outside integrations, a second oracle, signer rotation, on-chain HCS proof, mainnet.
