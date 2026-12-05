import Link from "next/link";
import { createPublicClient, decodeEventLog, http, parseAbi, type Address, type Hex } from "viem";
import { Reason, type ReasonName } from "@naysayer/core/reasons";
import { HEDERA_TESTNET } from "@naysayer/core/hedera";
import { PageHead, Ext } from "@/ui/page-head";
import { CONFIG, when } from "@/lib/hcs";

export const revalidate = 30;
export const metadata = {
  title: "Vault · NAYSAYER",
  description: "The mandate a contract enforces, read live from chain, and every decision the vault has made: granted or refused, each one a transaction.",
};

const NAME_BY_CODE = Object.fromEntries(Object.entries(Reason).map(([k, v]) => [v, k])) as Record<number, ReasonName>;
const pretty = (n: string) => n.replaceAll("_", " ").toLowerCase();
const T = HEDERA_TESTNET.tokens;
const H = CONFIG.hashscan;
const h2 = "stamp-voice border-b-2 border-ink pb-2 text-[30px] sm:text-[38px]";

const vaultAbi = parseAbi([
  "function params() view returns (address executor, address naysayerSigner, address baseToken, address quoteToken, uint8 baseDecimals, uint8 quoteDecimals, address oracle, uint32 maxOracleAge, uint16 maxSlippageBps, uint32 cooldown, uint32 maxVerdictAge, bool requireVerdict)",
  "function paused() view returns (bool)",
  "function nonce() view returns (uint256)",
  "function bondPool() view returns (address)",
  "function maxTradeIn(address) view returns (uint256)",
  "function maxDailyIn(address) view returns (uint256)",
  "function owner() view returns (address)",
  "event Decision(bytes32 indexed intentHash, bool allowed, uint8 reason, uint64 hcsSeq, uint256 amountIn, uint256 amountOut)",
]);

type DecisionRow = { vault: string; ts: string; tx: string; allowed: boolean; reason: number; hcsSeq: number; amountIn: bigint; amountOut: bigint };

async function decisions(vaultId: string, label: string): Promise<DecisionRow[]> {
  const r = await fetch(`${CONFIG.mirror}/api/v1/contracts/${vaultId}/results/logs?order=desc&limit=50`, { next: { revalidate: 30 } });
  if (!r.ok) throw new Error(`Mirror Node responded ${r.status}`);
  const j = (await r.json()) as { logs: { data: Hex; topics: Hex[]; timestamp: string; transaction_hash: string }[] };
  const rows: DecisionRow[] = [];
  for (const l of j.logs) {
    try {
      const ev = decodeEventLog({ abi: vaultAbi, data: l.data, topics: l.topics as [Hex, ...Hex[]] });
      if (ev.eventName !== "Decision") continue;
      const a = ev.args;
      rows.push({ vault: label, ts: l.timestamp, tx: l.transaction_hash, allowed: a.allowed, reason: a.reason, hcsSeq: Number(a.hcsSeq), amountIn: a.amountIn, amountOut: a.amountOut });
    } catch {
      /* not a Decision event */
    }
  }
  return rows;
}

async function mandate() {
  const client = createPublicClient({ transport: http(HEDERA_TESTNET.rpc) });
  const address = CONFIG.vaultAddress as Address;
  const read = (functionName: string, args: unknown[] = []) => client.readContract({ address, abi: vaultAbi, functionName: functionName as "paused", args: args as [] }) as Promise<unknown>;
  const [p, paused, nonce, bond, capW, dayW, capU, dayU, owner] = await Promise.all([
    read("params"),
    read("paused"),
    read("nonce"),
    read("bondPool"),
    read("maxTradeIn", [T.WHBAR.address]),
    read("maxDailyIn", [T.WHBAR.address]),
    read("maxTradeIn", [T.USDC_SS.address]),
    read("maxDailyIn", [T.USDC_SS.address]),
    read("owner"),
  ]);
  const pr = p as readonly [Address, Address, Address, Address, number, number, Address, number, number, number, number, boolean];
  return { executor: pr[0], signer: pr[1], oracle: pr[6], maxOracleAge: pr[7], maxSlippageBps: pr[8], cooldown: pr[9], maxVerdictAge: pr[10], requireVerdict: pr[11], paused: paused as boolean, nonce: nonce as bigint, bond: bond as Address, capW: capW as bigint, dayW: dayW as bigint, capU: capU as bigint, dayU: dayU as bigint, owner: owner as Address };
}

async function balances(): Promise<Record<string, number>> {
  const r = await fetch(`${CONFIG.mirror}/api/v1/accounts/${CONFIG.vaultId}/tokens`, { next: { revalidate: 30 } });
  if (!r.ok) return {};
  const j = (await r.json()) as { tokens: { token_id: string; balance: number }[] };
  return Object.fromEntries(j.tokens.map((t) => [t.token_id, t.balance]));
}

export default async function Vault() {
  const [m, bal, v2, v1] = await Promise.all([
    mandate().catch(() => null),
    balances().catch(() => ({}) as Record<string, number>),
    decisions(CONFIG.vaultId, "v2").catch(() => null),
    decisions(CONFIG.vaultV1Id, "v1").catch(() => null),
  ]);
  const rows = [...(v2 ?? []), ...(v1 ?? [])].sort((a, b) => Number(b.ts) - Number(a.ts));
  const granted = rows.filter((r) => r.allowed).length;

  return (
    <>
      <PageHead
        eyebrow="On-chain enforcement"
        title="The vault"
        lead="A ruling you can ignore is advice. This contract holds the treasury agent's tokens and trades only inside its owner's mandate, and only with a fresh granted ruling. Everything on this page is read from Hedera just now."
      />

      <h2 className={h2}>The mandate</h2>
      {!m ? (
        <p className="mono mt-3 text-[13px] text-nay-ink">The Hedera RPC did not answer just now. Reload to retry.</p>
      ) : (
        <dl className="mt-2">
          {(
            [
              ["contract", <Ext key="c" href={`${H}/contract/${CONFIG.vaultId}`}>{`${CONFIG.vaultId} · ${CONFIG.vaultAddress}`}</Ext>],
              ["status", m.paused ? "PAUSED by the owner: every request is refused" : "active"],
              ["holds", `${(bal[T.WHBAR.id] ?? 0) / 1e8} WHBAR · ${(bal[T.USDC_SS.id] ?? 0) / 1e6} USDC`],
              ["allowed tokens (by ID)", `WHBAR ${T.WHBAR.id} · USDC ${T.USDC_SS.id}`],
              ["caps: WHBAR", `${Number(m.capW) / 1e8} per trade · ${Number(m.dayW) / 1e8} per day`],
              ["caps: USDC", `${Number(m.capU) / 1e6} per trade · ${Number(m.dayU) / 1e6} per day`],
              ["allowed target", `SaucerSwap V2 router ${HEDERA_TESTNET.saucerswap.router.id}`],
              ["price oracle", `Chainlink HBAR/USD ${m.oracle} · answers older than ${m.maxOracleAge} s are refused`],
              ["slippage", `minimum output must be within ${m.maxSlippageBps / 100}% of the oracle price`],
              ["cooldown", `${m.cooldown} s between trades`],
              ["ruling required", m.requireVerdict ? `yes: signed by ${m.signer}, at most ${m.maxVerdictAge} s old` : "no"],
              ["executor (the agent's key)", `${m.executor} · can only call execute()`],
              ["owner (sets the mandate)", m.owner],
              ["bond", m.bond === "0x0000000000000000000000000000000000000000" ? "none" : <Ext key="b" href={`${H}/contract/${CONFIG.bondId}`}>{`NaysayerBond ${CONFIG.bondId}: pays the agent if a granted trade fails`}</Ext>],
              ["next nonce", m.nonce.toString()],
            ] as [string, React.ReactNode][]
          ).map(([k, v]) => (
            <div key={k} className="grid gap-1 border-b border-line py-2.5 sm:grid-cols-[15rem_1fr]">
              <dt className="text-[15px] text-muted">{k}</dt>
              <dd className="mono break-words text-[13px]">{v}</dd>
            </div>
          ))}
        </dl>
      )}

      <h2 className={`${h2} mt-12`}>Every decision the contract made</h2>
      <p className="mt-3 max-w-[68ch] text-[16px]">
        Each row is a <span className="mono text-[13.5px]">Decision</span> event. A refusal is a successful transaction, not a revert, so a &ldquo;no&rdquo; leaves the same kind of
        record as a &ldquo;yes&rdquo;.
        {rows.length > 0 && (
          <>
            {" "}
            So far: <strong>{granted}</strong> granted, <strong>{rows.length - granted}</strong> refused.
          </>
        )}
      </p>
      {v2 === null && v1 === null ? (
        <p className="mono mt-3 text-[13px] text-nay-ink">The Mirror Node did not answer just now. Reload to retry.</p>
      ) : rows.length === 0 ? (
        <p className="mt-6 rounded-lg border border-dashed border-line-strong p-8 text-center text-muted">No decisions yet.</p>
      ) : (
        <div className="overflow-x-auto">
          <table className="mono mt-3 w-full min-w-[42rem] border-collapse text-left text-[12.5px]">
            <thead className="text-muted">
              <tr className="border-b border-line">
                <th className="py-2 pr-3 font-normal">consensus time</th>
                <th className="py-2 pr-3 font-normal">decision</th>
                <th className="py-2 pr-3 font-normal">reason</th>
                <th className="py-2 pr-3 text-right font-normal">in</th>
                <th className="py-2 pr-3 text-right font-normal">out</th>
                <th className="py-2 pr-3 font-normal">ruling</th>
                <th className="py-2 font-normal">proof</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr key={r.tx} className="border-b border-line align-top">
                  <td className="py-2 pr-3 whitespace-nowrap">{when(r.ts).utc}</td>
                  <td className={`py-2 pr-3 font-medium ${r.allowed ? "text-granted" : "text-nay-ink"}`}>{r.allowed ? "GRANTED" : "REFUSED"}</td>
                  <td className="py-2 pr-3">{r.allowed ? "all checks passed" : pretty(NAME_BY_CODE[r.reason] ?? `code ${r.reason}`)}</td>
                  <td className="py-2 pr-3 text-right">{r.amountIn.toString()}</td>
                  <td className="py-2 pr-3 text-right">{r.allowed ? r.amountOut.toString() : "0"}</td>
                  <td className="py-2 pr-3">
                    {r.hcsSeq > 0 ? (
                      <Link className="underline underline-offset-2" href={`/ruling/${r.hcsSeq}`}>
                        № {String(r.hcsSeq).padStart(4, "0")}
                      </Link>
                    ) : (
                      "none"
                    )}
                  </td>
                  <td className="py-2 whitespace-nowrap">
                    <Ext href={`${H}/transaction/${r.tx}`}>transaction</Ext> · vault {r.vault}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      <p className="mono mt-2 text-[12px] text-muted">Amounts are in the token&rsquo;s smallest units (WHBAR 8 decimals, USDC 6). Vault v1 is the first deployment, before the bond hook.</p>

      <h2 className={`${h2} mt-12`}>The same ruling on Bitcoin</h2>
      <p className="mt-3 max-w-[68ch] text-[16px]">
        <strong>NaysayerGate</strong> on Tachi (Bitcoin Signet) checks the same signature and emits the same event, carrying the Hedera ledger number. It moves a test token,
        because contracts on Tachi cannot hold native BTC yet.
      </p>
      <dl className="mt-2">
        {(
          [
            ["gate", "0xecdb36f2fd40e3d76a2409809326c2fc86c32de1 · cap 100 tNAY per transfer · one allowed recipient"],
            ["granted", <><Link className="underline underline-offset-2" href="/ruling/13">ruling № 0013</Link> · <Ext href="https://signet.tachibtcscan.com/tx/b8540b65ba0a12a3c7709923e24018f38a721e65f41fa4edf7323884cea5e9bc">Decision(true) on Tachi</Ext></>],
            ["refused", <><Link className="underline underline-offset-2" href="/ruling/14">ruling № 0014</Link> · <Ext href="https://signet.tachibtcscan.com/tx/239ea534d07222c79315748b46ed82f85155ad579fd01d28f555f33763f9f288">Decision(false) on Tachi</Ext></>],
          ] as [string, React.ReactNode][]
        ).map(([k, v]) => (
          <div key={k} className="grid gap-1 border-b border-line py-2.5 sm:grid-cols-[15rem_1fr]">
            <dt className="text-[15px] text-muted">{k}</dt>
            <dd className="mono break-words text-[13px]">{v}</dd>
          </div>
        ))}
      </dl>
    </>
  );
}
