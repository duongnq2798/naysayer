// Read-only: the vault holds ~4.23 USDC; a 5 USDC swap must now fail VAULT_BALANCE.
import { IntentSchema, HEDERA_TESTNET, NAYSAYER_DEPLOYMENT } from "@naysayer/core";
import { runChecks } from "@naysayer/guard";
const T = HEDERA_TESTNET.tokens;
const r = await runChecks(IntentSchema.parse({ vault: NAYSAYER_DEPLOYMENT.vault.address, kind: "SWAP_EXACT_IN", tokenIn: T.USDC_SS.address, tokenOut: T.WHBAR.address, amountIn: "5000000", minAmountOut: "99999999999", target: HEDERA_TESTNET.saucerswap.router.address, deadline: Math.floor(Date.now() / 1000) + 300 }));
for (const k of r.checks) console.log(`${k.ok ? "PASS" : "FAIL"} ${k.name}: ${k.detail}`);
process.exit(0);
