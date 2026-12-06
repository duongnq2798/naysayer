import { PageHead, Ext } from "@/ui/page-head";
import { CONFIG } from "@/lib/hcs";
import { ENS_NAME, resolveAgentRecords, resolveFleet } from "@/lib/ens";

export const revalidate = 60;

export const metadata = { title: "Integrate · NAYSAYER", description: "Ask before your agent trades: one call, one cent of testnet USDC, a signed ruling with a ledger receipt. SDK, MCP and ENS discovery." };

function Code({ children }: { children: string }) {
  return (
    <pre className="mono mt-3 overflow-x-auto rounded-md border border-line bg-surface p-4 text-[12.5px] leading-relaxed">
      <code>{children}</code>
    </pre>
  );
}

const h2 = "stamp-voice border-b-2 border-ink pb-2 text-[30px] sm:text-[38px]";

export default async function Integrate() {
  const [ens, fleet] = await Promise.all([resolveAgentRecords(), resolveFleet()]);
  const api = CONFIG.apiUrl || "https://<naysayer-api>";
  const sdk = `import { Naysayer } from "naysayer";

// Discover by name: resolves naysayer.eth on ENS, then checks the verdict signer against the ENS record.
const ns = await Naysayer.fromEns("naysayer.eth", {
  payer: { accountId: "0.0.YOUR_ACCOUNT", privateKey: process.env.HEDERA_PRIVATE_KEY },
});

const v = await ns.check({
  kind: "SWAP_EXACT_IN",
  tokenIn:  "0x0000000000000000000000000000000000003ad2", // WHBAR 0.0.15058
  tokenOut: "0x0000000000000000000000000000000000001549", // USDC  0.0.5449
  amountIn: "100000000",       // 1 WHBAR (8 decimals)
  minAmountOut: "48000",       // your floor, USDC (6 decimals)
  target: "0x0000000000000000000000000000000000159398",   // SaucerSwap V2 router
  memo: "why the agent wants this (treated as untrusted)",
});

if (!v.granted) throw new Error("NAY: " + v.reasonName);  // v.hcs.url is the receipt
// v.verdict + v.sig can be passed to a NaysayerVault for on-chain enforcement`;
  const mcp = `{
  "mcpServers": {
    "naysayer": {
      "command": "npx",
      "args": ["-y", "naysayer-mcp"],
      "env": {
        "NAYSAYER_ENS": "naysayer.eth",
        "HEDERA_ACCOUNT_ID": "0.0.YOUR_ACCOUNT",
        "HEDERA_PRIVATE_KEY": "…"
      }
    }
  }
}`;
  const back = [
    ["granted / reasonName", "The ruling, with one of the reason codes shared with the vault contract."],
    ["checks[]", "Each deterministic check with its numbers: oracle age, slippage floor, pool drift, allowlists."],
    ["critic", "The Claude critic’s vote and rationale. It can only turn a grant into a denial."],
    ["hcs.url", "The ruling on Hedera Consensus Service, written before your payment settled."],
    ["verdict + sig", `EIP-712 signed by ${CONFIG.signer}. The SDK verifies it for you (signatureValid).`],
    ["payment", "The x402 settlement transaction for your one cent."],
  ];
  return (
    <>
      <PageHead
        eyebrow="For agent builders"
        title="File a motion"
        lead="Ask before your agent trades. One call, one cent of testnet USDC, and you get a signed ruling with a ledger receipt. If the answer is no, your agent just saved itself a bad trade."
      />
      <p className="mb-8 rounded-md border border-dashed border-line-strong p-4 text-[15px]">
        Live endpoint: <span className="mono text-[13px]">{api}/v1/verdict</span> (Hedera testnet). Install: <span className="mono text-[13px]">npm i naysayer</span> · MCP:{" "}
        <span className="mono text-[13px]">npx naysayer-mcp</span>
      </p>
      <h2 className={h2}>Find it by name</h2>
      <p className="mt-3 max-w-[70ch] text-[16px]">
        Naysayer is discoverable as <strong className="mono text-[15px]">{ENS_NAME}</strong> (ENSv2, Sepolia). The SDK resolves the endpoint from the name and refuses to
        proceed if the verdict signer served by the endpoint differs from the one published under the name. Resolved live just now:
      </p>
      <dl className="mt-3">
        {ens.map((r) => (
          <div key={r.key} className="grid gap-1 border-b border-line py-2.5 sm:grid-cols-[16rem_1fr]">
            <dt className="mono text-[13px] text-brass">{r.key}</dt>
            <dd className="mono break-words text-[13px]">{r.value ?? <span className="text-nay-ink">could not resolve right now</span>}</dd>
          </div>
        ))}
      </dl>
      <h3 className="mt-8 text-[19px] font-medium">The fleet under the name</h3>
      <p className="mt-2 max-w-[70ch] text-[16px]">
        Agents that work with Naysayer live under it as subnames. The list comes from the <span className="mono text-[14px]">naysayer.fleet</span> record above, and each
        name is resolved live through the Universal Resolver (ENSIP-10: the subnames have no registry entry of their own). The treasury agent holds the right to edit its
        own name and nothing else: <span className="mono text-[14px]">naysayer.operator</span> was written by the agent&rsquo;s own key.
      </p>
      {fleet.length === 0 ? (
        <p className="mono mt-3 text-[13px] text-nay-ink">could not resolve the fleet right now</p>
      ) : (
        <div className="mt-3 grid gap-4 lg:grid-cols-2">
          {fleet.map((a) => (
            <div key={a.name} className="rounded-lg border border-line-strong bg-surface p-4">
              <p className="mono text-[15px] font-medium">{a.name}</p>
              <dl className="mt-2">
                {a.records.map((r) => (
                  <div key={r.key} className="border-t border-line py-2">
                    <dt className="mono text-[12px] text-brass">{r.key}</dt>
                    <dd className={r.key === "description" ? "text-[14px]" : "mono break-words text-[12.5px]"}>{r.value}</dd>
                  </div>
                ))}
              </dl>
            </div>
          ))}
        </div>
      )}
      <h2 className={`${h2} mt-12`}>1 · What you need</h2>
      <ul className="mt-3 max-w-[70ch] list-disc space-y-1 pl-5 text-[16px]">
        <li>
          A Hedera <strong>testnet</strong> account (ECDSA or ED25519), from portal.hedera.com.
        </li>
        <li>
          That account associated with USDC <span className="mono text-[14px]">0.0.429274</span>, with a little test USDC from faucet.circle.com (enter the{" "}
          <span className="mono text-[14px]">0.0.x</span> account ID, not the 0x address).
        </li>
      </ul>
      <h2 className={`${h2} mt-12`}>2 · TypeScript SDK</h2>
      <Code>{sdk}</Code>
      <h2 className={`${h2} mt-12`}>3 · MCP (Claude Code, Cursor, any agent)</h2>
      <Code>{mcp}</Code>
      <p className="mt-3 max-w-[70ch] text-[15px] text-muted">
        The server exposes one tool, <span className="mono text-[13px] text-ink">naysayer_check_action</span>. Its description tells the agent to call it before any swap or
        transfer, and to stop if the ruling is DENIED.
      </p>
      <h2 className={`${h2} mt-12`}>4 · What comes back</h2>
      <dl className="mt-2">
        {back.map(([k, v]) => (
          <div key={k} className="grid gap-1 border-b border-line py-3 sm:grid-cols-[14rem_1fr]">
            <dt className="mono text-[13px]">{k}</dt>
            <dd className="text-[15px] text-muted">{v}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-8 text-[15px]">
        Source and tests: <Ext href="https://github.com/duongnq2798/naysayer">github.com/duongnq2798/naysayer</Ext>
      </p>
    </>
  );
}
