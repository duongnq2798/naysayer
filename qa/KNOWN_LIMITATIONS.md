# Known limitations

What is real, what is partial, and what is missing, as of 2026-12-04.

## Business reality
- **External revenue is $0.12 (Dec 6, 13:48 UTC): 12 paid rulings from 3 accounts we do not control.** One of the three is an acquaintance of the builder; we do not know who the other two are, and we have no evidence that any of them is an integrated product rather than someone trying the service. Payments from accounts we own (the customer and treasury test agents) are tagged `builder` and excluded.
- **Inputs paid on chain:** a second price bought over x402 from a third-party feed, and Hedera network fees. Model inference, the largest cost, is still paid off chain in USD and booked as an estimate. The feed belongs to another hackathon team and may disappear; then rulings rest on one oracle and say so.
- **Testnet prices are not market prices.** The SaucerSwap testnet pool we trade against prices HBAR about 47× above Chainlink. Our granted swap "made" USDC only because of that mispricing. We make no profitability claim.

## Product
- Two intent kinds only: exact-in swap on one pair (WHBAR/USDC) and transfer.
- The vault supports one oracle-priced pair per deployment.
- Rulings take about 4–9 seconds through the public API (measured on three demo rulings after parallelising the reads; the target was 4). Paid rulings add settlement time.
- A retried request is charged again (no idempotency key).
- The default mandate for callers without a vault is fixed in code; overrides are limited to oracle age, slippage and drift bounds.
- The first eight rulings on the ledger have no action summary (the field was added at seq 9), and two Tachi rulings show the recipient as a Hedera-style ID. Ledger entries cannot be edited.

## Bond
- It holds cents (0.05 USDC after one payout) and pays a fixed 0.05 USDC. It demonstrates the mechanism, not meaningful cover.
- It covers one failure: a granted swap that then fails on a covered vault. A trade that executes at a poor but permitted price is not covered.
- The only payout so far came from a scenario we set up ourselves (see `docs/EVIDENCE.md`).

## ENS
- The name lives on **Sepolia**, not mainnet.
- Records use ENSIP-26 and ENSIP-25 keys plus our own `naysayer.*` keys. The ENSIP-25 registry address encoding for Hedera is our own derivation from a draft spec. No ENSIP-31 payment-preference record (its encoding for a Hedera-native token is unspecified) and no per-vault subnames.
- We run our own text resolver because the public ENSv2 resolver could not be written by a freshly registered v2 name.

## Tachi
- The gate moves a **test token we deployed** (contracts on SatVM cannot hold native BTC yet). It demonstrates enforcement, not a real DeFi action on Bitcoin.
- One mandate rule (one token cap, one allowed payee) and one executor.
- Verdicts for Tachi are still paid for on Hedera.

## Packaging and operations
- The SDK (`naysayer`) and MCP server (`naysayer-mcp`) are on npm at 0.1.0. Verified once from a clean folder: a paid check through `naysayer.eth` and an MCP `tools/list`. No other platform or Node version was tested.
- The API runs on serverless: the rate limiter does not hold across instances, and cold starts add latency.
- No monitoring, alerting or CI pipeline.

## Web app
- English only. Light theme by default with a dark toggle; the dark theme was checked by eye on the home page only.
- Lighthouse was run once per page on four pages (scores in the test report); no manual keyboard or screen-reader pass.
- Evidence rows on the Evidence page are written by hand from real transactions; the planned generator script does not exist yet.

## Security
See [`SECURITY_REPORT.md`](SECURITY_REPORT.md): single hot signer key, one oracle, no on-chain proof of HCS inclusion, no audit.
