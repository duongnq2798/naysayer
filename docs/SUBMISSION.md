# Submission text (draft for the ETHGlobal dashboard)

The builder pastes these into the form, edits them in his own words where he wants, and submits. Check the form's character limits when pasting. Do not submit numbers that have changed: re-read the Books page first.

## Project name
NAYSAYER

## Tagline (one line)
The agent that gets paid to say no: one-cent, ledger-anchored rulings that a vault enforces before your agent trades.

## Links
- Live demo: https://naysayer.vercel.app
- Repository: https://github.com/duongnq2798/naysayer
- API: https://naysayer-api.vercel.app · ENS: `naysayer.eth` (Sepolia)
- Video: (add after recording)

## Short description
Trading agents now hold keys, and the market already lies to them: on Hedera testnet there are tokens with the symbol USDC whose names are prompt injections. Naysayer is a separate agent that sells one thing, a ruling. An agent pays $0.01 over x402 and asks "should I do this, right now?". Naysayer runs deterministic checks (token IDs, oracle freshness, slippage, pool-vs-oracle drift, caps), lets a Claude critic make the answer stricter but never looser, writes the ruling to Hedera Consensus Service before the payment settles, and signs it. A vault contract executes only with a fresh granted ruling, and a refusal is a real transaction, not a revert. The same ruling is enforced on Bitcoin through a gate contract on Tachi Signet, and agents find Naysayer by its ENS name.

## How it's made
- **Contracts (Solidity, Foundry, 41 tests):** `NaysayerVault` on Hedera testnet holds HTS tokens through their ERC-20 facades, checks a mandate in a fixed order, verifies an EIP-712 ruling with `ecrecover`, swaps through SaucerSwap V2, and emits `Decision(allowed, reason, hcsSeq)` without reverting on refusal (a fuzz test covers that). `NaysayerGate` is a 3.2 KB version that fits Tachi's one-million-gas cap. `AgentRecordsResolver` is a small ENS text resolver.
- **Guard pipeline (TypeScript):** checks read the vault's own `preview`, the Chainlink HBAR/USD feed and SaucerSwap's QuoterV2; token metadata from the Mirror Node is treated as untrusted text. The critic is Claude Haiku, escalating to Sonnet on risk signals. A property-tested merge guarantees the critic can only deny. The ruling is submitted to HCS, then signed with the HCS sequence number inside the signature.
- **Payments:** `@x402/hono` and `@x402/hedera` on `hedera:testnet`. The middleware verifies the payment, the handler anchors and signs the ruling, and only then does settlement happen. A second HCS topic holds public books; payments from our own accounts are tagged and excluded from revenue.
- **Agents and tooling:** an SDK (`Naysayer.fromEns("naysayer.eth")`), an MCP server with one tool, and a treasury agent where Claude proposes direction and size while code fixes the token addresses, minimum output, nonce and deadline.
- **Web:** Next.js on Vercel, reading the ledger directly from the Hedera Mirror Node. The emblem on the home page is drawn from live data: the scales tilt by the share of denied rulings and each weight is one ruling. Visitors can file three preset motions and watch a real ruling land.
- **Hacky bits worth mentioning:** the Hedera JSON-RPC relay under-estimates gas for HTS calls, so granted swaps use fixed headroom; ENSv2's public resolver on Sepolia could not be written by a freshly registered v2 name, so we deployed our own; Tachi has no `eth_*` RPC, so the guard reads the gate through `tachi_evmCall`; the demo endpoint rate-limits itself by reading its own last entry on the ledger.
- **AI use:** Claude Code wrote nearly all of the code under the builder's direction. See `AI_USAGE.md` and `docs/HUMAN_CONTRIBUTIONS.md`.

## Partner prizes (pick these three)

### Hedera
*How we used it:* the vault runs on Hedera testnet and trades through SaucerSwap V2 with HTS tokens; every ruling and every ledger line is a Hedera Consensus Service message; rulings are paid in USDC over x402 on `hedera:testnet`; a treasury agent decides trades on its own and is checked before each one.
*Where:* `contracts/src/NaysayerVault.sol`, `packages/guard/src/ledger.ts`, `apps/api/src/routes.ts`, `apps/agent/src/run.ts`. Vault `0.0.11731441` (v2; the first deployment was `0.0.11727096`), topics `0.0.11727107` (verdicts) and `0.0.11727108` (books).
*Its own inputs, paid on chain:* before granting, Naysayer buys a second HBAR price over x402 from a third-party feed (`apps/api/src/data.ts`) and pays Hedera network fees for every ledger write, all from the account that receives its fees. It also bonds part of its revenue (`NaysayerBond` `0.0.11731452`) and has paid out once. Identity: ERC-8004 agentId 265 on Hedera testnet.
*Discoverable by other agents:* listed in the Blocky402 x402 directory for Hedera (bazaar extension), registered in ERC-8004, and resolvable as `naysayer.eth`.
*For "Most Profitable":* the books are public. As of Dec 6 they show $0.12 from 3 outside payers (12 rulings) against $0.11 of recorded costs; $0.21 from our own accounts is not counted.
*Feedback (builder to adjust):* HCS made the "record before settlement" idea simple. Pain points: gas estimation for HTS facade calls through the relay was too low and cost us a reverted transaction; hollow-account completion and token association are easy to get wrong; the Circle faucet only accepts the `0.0.x` form of an account.

### ENS
*How we used it:* `naysayer.eth` on ENSv2 Sepolia carries the agent's endpoint (ENSIP-26 `agent-endpoint[web]`), its context, its verdict signer, its ledger topic and its pay-to account. The SDK resolves the name before paying and refuses to continue if the endpoint's signer differs from the ENS record, so ENS is the trust anchor for who may issue rulings. The web app resolves the records live.
*The fleet:* `treasury.naysayer.eth` and `customer.naysayer.eth` resolve through the Universal Resolver with their own records (ENSIP-10: our `AgentFleetResolver` answers for the subtree). The treasury agent's own key holds the right to edit its own name only, and used it.
*Where:* `scripts/09-ens.ts`, `packages/sdk/src/index.ts` (`fromEns`), `contracts/src/ens/AgentRecordsResolver.sol`, `apps/web/src/lib/ens.ts`.
*Feedback (builder to adjust):* registration through the v2 registrar worked first time. The surprise was that `PublicResolverV2.canModifyName` returned false for a freshly registered v2 name (it consults the legacy NameWrapper), so we had to deploy our own resolver; a default writable resolver for new v2 names, or a documented factory, would help. ENSIP-25 is implemented (the name links to ERC-8004 agentId 265 on Hedera testnet); we had to derive the ERC-7930 encoding for chain 296 ourselves, so an example for non-mainnet chains in the ENSIP would help. ENSIP-31 does not say how to encode a Hedera-native token, so we left it out.

### Tachi
*How we used it:* `NaysayerGate` on Tachi Signet releases a token only with a fresh granted ruling. The ruling is the same EIP-712 message Naysayer anchors on Hedera, the gate verifies it with `ecrecover` on SatVM, and its event carries the Hedera ledger number. We ran one granted and one denied transfer.
*Where:* `contracts/src/tachi/NaysayerGate.sol`, `packages/guard/src/checks.ts` (`runTachiChecks`), `scripts/10-tachi-claim.ts`, `scripts/11-tachi-gate.ts`. Gate `0xecdb36f2fd40e3d76a2409809326c2fc86c32de1`.
*Feedback (builder to adjust):* the TypeScript SDK's deploy/call builders were enough to ship a contract in an evening, and the team answered quickly in Telegram. Friction: the deposit claim needs a fee that the docs' example leaves at zero ("fee below minimum"); `tachi_depositStatus` kept saying "claimable" after a successful claim; the one-million-gas cap forced a separate lean contract; contracts cannot hold native BTC, so the demo moves a test token.

## What to say if asked "what's next"
Outside integrations first (the SDK and MCP server are ready), then a second oracle, signer rotation, on-chain proof of HCS inclusion, and mainnet.
