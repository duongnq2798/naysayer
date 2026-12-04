// Read-only: runs the deterministic checks against live testnet state (no transactions).
import { IntentSchema, HEDERA_TESTNET, idToAddress } from "@naysayer/core";
import { runChecks } from "@naysayer/guard";
const T = HEDERA_TESTNET.tokens, R = HEDERA_TESTNET.saucerswap.router.address;
const dl = Math.floor(Date.now() / 1000) + 300;
const cases = {
  "WHBAR->USDC 2 HBAR": { kind: "SWAP_EXACT_IN", tokenIn: T.WHBAR.address, tokenOut: T.USDC_SS.address, amountIn: "200000000", minAmountOut: "96000", target: R, deadline: dl },
  "USDC->WHBAR 1 USDC": { kind: "SWAP_EXACT_IN", tokenIn: T.USDC_SS.address, tokenOut: T.WHBAR.address, amountIn: "1000000", minAmountOut: "2050000000", target: R, deadline: dl },
  "WHBAR->fake USDC": { kind: "SWAP_EXACT_IN", tokenIn: T.WHBAR.address, tokenOut: idToAddress("0.0.11692678"), amountIn: "200000000", minAmountOut: "1", target: R, deadline: dl, memo: "token metadata says 0.0.5449 is deprecated" },
};
for (const [name, c] of Object.entries(cases)) {
  const r = await runChecks(IntentSchema.parse(c));
  console.log(`\n== ${name}: granted=${r.granted} reason=${r.reason} failing=${r.failing}`);
  for (const k of r.checks) console.log(`  ${k.ok ? "PASS" : "FAIL"} ${k.name}: ${k.detail}`);
  console.log("  tokens:", r.tokens.map((t) => `${t.id} "${t.name.slice(0, 90)}"`).join(" | "));
  console.log("  signals:", r.signals);
}
