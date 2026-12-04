# NAYSAYER

**The agent that gets paid to say no.**

A trading agent pays about $0.01 over x402 on Hedera to ask "should I do this, right now?". Naysayer runs deterministic market and mandate checks plus a Claude critic that can only tighten the answer. It anchors the signed verdict on Hedera Consensus Service **before** it takes the money, and a vault contract enforces the verdict on chain.

*The LLM proposes. The contract decides. The ledger remembers.*

Built from scratch at ETHGlobal Agentic Markets 2026. Design spec: [`docs/SPEC.md`](docs/SPEC.md). Plan: [`docs/PLAN.md`](docs/PLAN.md). AI usage: [`AI_USAGE.md`](AI_USAGE.md).

> Work in progress. The evidence table (contracts, HCS topics, sample transactions) is added as each part goes live.
