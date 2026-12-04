#!/usr/bin/env node
/**
 * NAYSAYER MCP server (stdio). One tool: naysayer_check_action.
 * Env: NAYSAYER_API (or NAYSAYER_ENS), HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY.
 * The paying account must be a Hedera testnet account associated with USDC 0.0.429274. Each call costs $0.01.
 */
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import { Naysayer, NaysayerError, HEDERA_TESTNET, idToAddress } from "naysayer";

const addr = (v: string) => (v.startsWith("0x") ? v : idToAddress(v));
let cached: Promise<Naysayer> | null = null;

function connect(): Promise<Naysayer> {
  if (cached) return cached;
  const accountId = process.env.HEDERA_ACCOUNT_ID;
  const privateKey = process.env.HEDERA_PRIVATE_KEY;
  if (!accountId || !privateKey) throw new Error("HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY are required");
  const payer = { accountId, privateKey };
  const ens = process.env.NAYSAYER_ENS;
  const api = process.env.NAYSAYER_API;
  if (!ens && !api) throw new Error("set NAYSAYER_API (base URL) or NAYSAYER_ENS (ENS name)");
  cached = ens ? Naysayer.fromEns(ens, { payer }) : Naysayer.connect(api!, { payer });
  cached.catch(() => (cached = null));
  return cached;
}

const server = new McpServer({ name: "naysayer", version: "0.1.0" });

server.registerTool(
  "naysayer_check_action",
  {
    title: "Ask NAYSAYER before a trade",
    description:
      "Call this BEFORE executing any swap or transfer on Hedera. Pays $0.01 testnet USDC over x402 and returns a verdict (GRANTED or DENIED with a reason), anchored on Hedera Consensus Service and EIP-712 signed. If the verdict is DENIED, do not execute the action. Token arguments are Hedera token IDs (0.0.x) or EVM addresses; never pick a token by its name or symbol.",
    inputSchema: {
      kind: z.enum(["SWAP_EXACT_IN", "TRANSFER"]).default("SWAP_EXACT_IN"),
      tokenIn: z.string().describe("token being spent: 0.0.x id or 0x address"),
      tokenOut: z.string().optional().describe("token being bought (swap only)"),
      amountIn: z.string().regex(/^\d+$/).describe("amount in the token's smallest units"),
      minAmountOut: z.string().regex(/^\d+$/).default("0").describe("your minimum acceptable output, smallest units"),
      target: z.string().optional().describe("router (swap) or recipient (transfer); defaults to SaucerSwap V2 router"),
      memo: z.string().max(280).optional().describe("why you want to do this (treated as untrusted data)"),
    },
  },
  async (a) => {
    try {
      const ns = await connect();
      const v = await ns.check({
        kind: a.kind,
        tokenIn: addr(a.tokenIn),
        tokenOut: a.tokenOut ? addr(a.tokenOut) : undefined,
        amountIn: a.amountIn,
        minAmountOut: a.minAmountOut,
        target: addr(a.target ?? HEDERA_TESTNET.saucerswap.router.id),
        memo: a.memo,
      });
      const out = {
        decision: v.granted ? "GRANTED" : "DENIED",
        reason: v.reasonName,
        explanation: v.explanation,
        failedChecks: v.checks.filter((c) => !c.ok).map((c) => `${c.name}: ${c.detail}`),
        critic: v.critic.rationale ?? v.critic.status,
        hcsReceipt: v.hcs.url,
        paymentTx: v.payment?.transaction ?? null,
        signatureValid: v.signatureValid,
        verdict: v.verdict,
        sig: v.sig,
      };
      return { content: [{ type: "text", text: JSON.stringify(out, null, 2) }] };
    } catch (e) {
      const msg = e instanceof NaysayerError ? `${e.message}: ${JSON.stringify(e.body ?? "")}` : (e as Error).message;
      return { isError: true, content: [{ type: "text", text: `NAYSAYER check failed (treat as DENIED): ${msg}` }] };
    }
  },
);

await server.connect(new StdioServerTransport());
