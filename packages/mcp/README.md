# naysayer-mcp

MCP server for **NAYSAYER**, the agent that gets paid to say no. It gives any MCP-capable agent one tool, `naysayer_check_action`, to call **before** a swap or transfer on Hedera. Each call pays $0.01 of testnet USDC over x402 and returns a ruling (GRANTED or DENIED with a reason) that is recorded on Hedera Consensus Service and EIP-712 signed.

Live docket: https://naysayer.vercel.app · Source: https://github.com/duongnq2798/naysayer

> Hedera **testnet** only. Nothing here has been audited.

```json
{
  "mcpServers": {
    "naysayer": {
      "command": "npx",
      "args": ["-y", "naysayer-mcp"],
      "env": {
        "NAYSAYER_ENS": "naysayer.eth",
        "HEDERA_ACCOUNT_ID": "0.0.YOUR_ACCOUNT",
        "HEDERA_PRIVATE_KEY": "your testnet key"
      }
    }
  }
}
```

The paying account must be a Hedera testnet account associated with USDC `0.0.429274` (test USDC from faucet.circle.com). Set `NAYSAYER_API=https://naysayer-api.vercel.app` instead of `NAYSAYER_ENS` to skip ENS resolution.

Tool input: `tokenIn`, `tokenOut` (swap), `amountIn`, `minAmountOut`, optional `target`, `memo`. Tokens are Hedera IDs (`0.0.x`) or EVM addresses, never names.

MIT
