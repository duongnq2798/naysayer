# Human contributions

> **Draft, to be confirmed by the builder before submission.** It lists only what the session records show. The builder should correct anything that is wrong and add what is missing; nothing here should be claimed that did not happen.

NAYSAYER was built by one person, Duong Nguyen, working with Claude Code. Nearly all of the code, tests, scripts and documents in this repository were written by the AI under his direction. This file says plainly what the human did, so the split is clear.

## Decisions the builder made
- Entered the **Classic / Start from Scratch** track, and so ruled out reusing any earlier project's code, design or brand.
- Approved the product: a paid, ledger-anchored "guard" agent rather than another trading bot, with the partner set Hedera + ENS + Tachi.
- Set the honesty rules the project follows: no fake transactions, metrics or revenue; payments from our own wallets are not revenue.
- On Dec 4, compared an alternative "master prompt" plan against the work in progress and chose to keep NAYSAYER, adding the QA documents, the human-contribution record and a judge review from that plan.
- Approved the visual direction after seeing the first build (bone paper, ink, one vermilion stamp; light theme by default), then asked for a stronger visual identity: animated shapes that match the courtroom idea. That request led to the Tribunal emblem.
- Asked for a favicon and a share card for every page, with the brief "clean, striking, not crowded".
- Set the order of work during the build: paid verdicts first, then the web app, public hosting, ENS, Tachi, then README and QA.

## Things only the builder could do, and did
- Registered for the event, staked, created the project entry on the ETHGlobal dashboard and ticked the legal acknowledgements.
- Created and funded the testnet accounts: Hedera portal faucet (reCAPTCHA), Circle USDC faucet for the customer agent, a Bitcoin Signet faucet for the Tachi key, Sepolia ETH for the ENS key.
- Joined the Tachi Telegram group, approved the message asking about RPC access, and relayed the team's answers.
- Created the public GitHub repository.
- Supplied the Anthropic API key, and added the three secrets to the Vercel project himself (the AI is not allowed to enter credentials).
- Granted the specific permission rule that let the AI run the testnet scripts, after the AI's own safety classifier blocked a testnet transfer.

## Review and control during the build
- The AI reported after each step with links to the transactions; the builder decided whether to continue, and several times redirected the work.
- The AI stopped and asked whenever an action needed the builder: moving funds, entering secrets, creating accounts, publishing.

## Still to be done by the builder
- Read the contracts and the guard pipeline closely enough to explain them to judges.
- Record and narrate the demo video (no AI voice).
- Review and submit the project on the ETHGlobal dashboard.
- Answer judges' questions.
- Log in to npm so the SDK and MCP server can be published, and invite other teams to try it.
