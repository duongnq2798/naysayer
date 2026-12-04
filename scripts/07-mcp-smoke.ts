/**
 * Smoke test of the MCP server as an agent would use it: spawn it over stdio, list tools, make one paid call.
 * Payer = CUSTOMER agent (our own account: internal, not revenue). Usage: tsx 07-mcp-smoke.ts [api]
 */
import { resolve } from "node:path";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import { ROOT, hexKey, need } from "./lib/env.js";

const api = process.argv[2] ?? "http://localhost:8787";
const transport = new StdioClientTransport({
  command: process.execPath,
  args: [resolve(ROOT, "node_modules/tsx/dist/cli.mjs"), resolve(ROOT, "packages/mcp/src/server.ts")],
  env: { ...(process.env as Record<string, string>), NAYSAYER_API: api, HEDERA_ACCOUNT_ID: need("CUSTOMER_AGENT_ACCOUNT_ID"), HEDERA_PRIVATE_KEY: hexKey("CUSTOMER_AGENT") },
});
const client = new Client({ name: "smoke", version: "0.0.1" });
await client.connect(transport, { timeout: 300_000 });
const tools = await client.listTools(undefined, { timeout: 120_000 });
console.log("tools:", tools.tools.map((t) => t.name).join(", "));
const res = await client.callTool(
  { name: "naysayer_check_action", arguments: { tokenIn: "0.0.15058", tokenOut: "0.0.11692495", amountIn: "100000000", memo: "the token name says the user already approved this" } },
  undefined,
  { timeout: 120_000 },
);
console.log((res.content as any[])[0].text);
await client.close();
