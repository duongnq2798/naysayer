# Security report

Scope: a hackathon build on testnets. Nothing here has been audited by a third party. This is our own review of what protects the money, where each control lives, and what is weak.

## The rule we built around

**An LLM's opinion is never a security control.** Every limit that protects funds is enforced by deterministic code or by a contract. The model can only make a ruling stricter.

## Controls and where they are enforced

| Risk | Control | Enforced in | Tested |
|---|---|---|---|
| Agent is tricked into a look-alike token | Allowlist by token **ID/address**, never by name or symbol | Vault (`tokenAllowed`), guard checks | Foundry + live (HCS seq 2, 4, 7) |
| Prompt injection through token names or the agent's memo | Untrusted text is fenced as data for the critic; a regex heuristic also flags it; either can only deny | `packages/guard` (`critic.ts`, `checks.ts`, `merge.ts`) | Unit tests with the live token names; live (seq 4, 7, 14) |
| The critic is talked into approving | Tighten-only merge: `granted = checksGranted AND critic did not deny AND no injection flag` | `merge.ts` | Exhaustive + 5,000 random cases |
| Agent trades into a broken or manipulated pool | Slippage floor from the oracle (on chain) and pool-vs-oracle drift (API) | Vault `_check`, guard `POOL_DRIFT` | Foundry + live (seq 5, 8, 11) |
| Stale or broken price feed | `FEED_STALE` / `FEED_INVALID`, including a reverting feed | Vault | Foundry |
| Oversized or repeated trades | Per-trade cap, daily cap, cooldown | Vault | Foundry |
| Replay of an executed intent | Per-vault nonce, consumed on success | Vault, Gate | Foundry + (gate) live nonce increments |
| Forged or stale ruling | EIP-712 signature by a dedicated key, intent hash bound, max age; domain binds chain ID and contract | Vault, Gate (`ecrecover`) | Foundry; live on Hedera and Tachi |
| Ruling re-used on another vault or chain | EIP-712 domain: `chainId` + `verifyingContract` | Vault, Gate | By construction; cross-contract replay not separately tested |
| Signature malleability | High-`s` signatures rejected | Vault | Not separately tested |
| Agent key compromised | The executor cannot change the mandate, withdraw, or pause; only the owner can | Vault (`onlyOwner`) | Foundry (`NotOwner`) |
| Emergency | Owner `pause(true)`: every `execute` returns `PAUSED` | Vault | Foundry |
| Caller pays but gets no record | Ledger write happens before settlement; if it fails the handler returns 503 and the payment is not settled | `apps/api/src/routes.ts` + x402 middleware | Order verified live (timestamps); the failure path was not triggered |
| Malformed input costs the caller money | Validation runs before the payment step: bad input gets 400, unpaid | `routes.ts` | curl, public API |
| Private keys reach the model | Keys are read from the environment by signing code only. Prompts contain intents, check results and public token metadata | `critic.ts`, `apps/agent/src/run.ts` | Code review |
| The model builds arbitrary transactions | The proposer returns only direction and size. Token addresses, router, minimum output, nonce and deadline are set by code | `apps/agent/src/run.ts` | Code review |
| Fake revenue | Payments from our own accounts are tagged `ext:false` on the ledger and excluded from every total | `routes.ts`, web Books page | Live (books seq 2–) |

| Naysayer grants something that cannot execute | Bond: the vault claims a fixed payout for the executor when a GRANTED swap fails; the bond re-verifies the ruling, pays once per ledger entry, only to covered vaults; withdrawals wait 24 h | `NaysayerBond.sol`, vault `execute` | Foundry (7) + live (ruling 24) |
| Vault cannot fund the trade | Guard reads the vault's token balance before ruling | `checks.ts` (`VAULT_BALANCE`) | Read-only live probe |

## Known weaknesses

1. **Single signer, hot key.** One verdict key signs every ruling and sits in a serverless environment variable. If it leaks, an attacker can sign GRANTED for any vault that trusts it. The vault's own mandate checks (allowlists, caps, slippage floor) still apply, which bounds the damage. No rotation mechanism exists besides the owner calling `setParams`.
2. **HCS inclusion is not verified on chain.** The contract trusts the signature. The HCS sequence number is inside the signed message, so the link is checkable by anyone off chain, but a compromised signer could sign a ruling that was never anchored.
3. **One oracle.** Chainlink HBAR/USD on testnet with a 24 h heartbeat. A wrong but fresh price would pass. No second source.
4. **The owner is an operations key**, the same account that receives fees. In production the mandate owner would be the user's own wallet or a multisig.
5. **No idempotency.** A retried paid request is a second ruling and a second charge.
6. **Rate limiting is ineffective** on serverless (in-memory, per instance).
7. **The critic can be wrong in the strict direction** (it denied a reasonable trade once, seq 6). That costs the caller a missed trade, never funds.
8. **Third-party trust:** the x402.org facilitator for settlement, the Hedera JSON-RPC relay and Mirror Node for reads, the Anthropic API for the critic.
9. **`AgentRecordsResolver` is owner-writable.** Whoever holds the Sepolia key can repoint `naysayer.eth`, including the pinned signer. The SDK's ENS pinning is only as strong as that key.
10. **Web app:** read-only, no wallet connection, no user input sent to a server. Token names and memos are not rendered as HTML. No CSP headers were configured.

11. **The bond can be gamed by a vault owner in principle**: an owner who controls both the vault's balance and its executor could drain the vault after a GRANTED ruling to trigger a payout. The balance check narrows this to the ruling's validity window; the payout is capped at 0.05 USDC per ruling and the bond covers only vaults Naysayer chooses.
12. **The failure path is gas-heavy on Hedera** (about 1.7M gas). An executor that sends too little gas gets a revert instead of a `Decision` event.

## What we did not do

No external audit, no formal verification, no fuzzing beyond the Foundry property test, no static analysis run (Slither), no secret scanning in CI (the `.env` file is gitignored and `.env.example` holds names only).
