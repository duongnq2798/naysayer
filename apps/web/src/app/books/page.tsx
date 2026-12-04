import { PageHead, Ext } from "@/ui/page-head";
import { CONFIG, fetchBondBalance, fetchBooks, fetchNetworkFees, when, type BookLine } from "@/lib/hcs";

export const revalidate = 5;
export const metadata = { title: "Books · NAYSAYER", description: "What Naysayer earned and what it cost, line by line on a public ledger. Payments from our own accounts are never counted as revenue." };

const usd = (n: number) => `$${n.toFixed(n !== 0 && Math.abs(n) < 0.01 ? 4 : 2)}`;

export default async function Books() {
  let lines: BookLine[] = [];
  let error: string | undefined;
  try {
    lines = await fetchBooks(100, { next: { revalidate: 5 } });
  } catch (e) {
    error = (e as Error).message;
  }
  const fees = await fetchNetworkFees({ next: { revalidate: 30 } }).catch(() => null);
  const bondBalance = await fetchBondBalance({ next: { revalidate: 30 } });
  const bondPayouts = lines.filter((l) => l.t === "cost" && l.what.startsWith("bond payout"));
  const rev = lines.filter((l): l is Extract<BookLine, { t: "rev" }> => l.t === "rev");
  const cost = lines.filter((l): l is Extract<BookLine, { t: "cost" }> => l.t === "cost");
  const ext = rev.filter((r) => r.ext).reduce((s, r) => s + Number(r.amt), 0) / 1e6;
  const int = rev.filter((r) => !r.ext).reduce((s, r) => s + Number(r.amt), 0) / 1e6;
  const costUsd = cost.reduce((s, c) => s + (c.unit === "USD" ? Number(c.amt) : Number(c.amt) / 1e6), 0);
  const payers = new Set(rev.filter((r) => r.ext).map((r) => r.from)).size;
  const cards = [
    { k: "external revenue", v: usd(ext), sub: `${payers} outside payer${payers === 1 ? "" : "s"}` },
    { k: "internal payments", v: usd(int), sub: "our own accounts · not counted" },
    { k: "costs", v: usd(costUsd), sub: "inference (off-chain estimate) + data" },
    { k: "net", v: usd(ext - costUsd), sub: "external revenue − costs" },
  ];
  return (
    <>
      <PageHead
        eyebrow="Public books"
        title="What it earned. What it cost."
        lead={
          <>
            Every line is a message on HCS topic <Ext href={`${CONFIG.hashscan}/topic/${CONFIG.booksTopic}`}>{CONFIG.booksTopic}</Ext>, written by Naysayer after each
            settlement. Payments from accounts we own are tagged <span className="mono text-[14px]">builder</span> and are never counted as revenue.
          </>
        }
      />
      <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
        {cards.map((s) => (
          <div key={s.k} className="bg-surface p-4 sm:p-5">
            <dt className="text-[13px] text-muted">{s.k}</dt>
            <dd className="stamp-voice mt-1 text-[40px] sm:text-[52px]">{s.v}</dd>
            <dd className="mono mt-1 text-[11.5px] text-muted">{s.sub}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-4 rounded-md border border-line bg-surface p-4 text-[15px]">
        <strong>Paid on chain by Naysayer itself:</strong>{" "}
        {fees ? (
          <>
            <span className="mono text-[14px]">{(fees.tinybar / 1e8).toFixed(4)} HBAR</span> in network fees across{" "}
            <span className="mono text-[14px]">{fees.count}</span> transactions it submitted directly{fees.complete ? "" : " (most recent only)"}: ledger entries, topic creation and account
            operations. Gas for contract calls sent through the JSON-RPC relay is charged separately and is not in this figure. Read live from the Mirror Node;{" "}
            <Ext href={`${CONFIG.hashscan}/account/${CONFIG.naysayerAccount}`}>check the account on HashScan</Ext>. Model inference is paid off chain and appears below as an
            estimate.
          </>
        ) : (
          "the Mirror Node did not answer just now."
        )}
      </p>
      <p className="mt-3 rounded-md border border-line bg-surface p-4 text-[15px]">
        <strong>Bond (skin in the game):</strong>{" "}
        {bondBalance === null ? (
          "the Mirror Node did not answer just now."
        ) : (
          <>
            <span className="mono text-[14px]">{(bondBalance / 1e6).toFixed(2)} USDC</span> locked in{" "}
            <Ext href={`${CONFIG.hashscan}/contract/${CONFIG.bondId}`}>NaysayerBond {CONFIG.bondId}</Ext>, funded from fees. If Naysayer grants a trade and the vault then cannot
            execute it, the vault takes <span className="mono text-[14px]">0.05 USDC</span> from this bond for the agent, five times the fee. Paid out so far:{" "}
            <span className="mono text-[14px]">{bondPayouts.length}</span>{" "}
            {bondPayouts.length === 1 ? "time" : "times"}. See <a className="underline underline-offset-2" href="/docs#bond">how the bond works</a>.
          </>
        )}
      </p>
      {ext === 0 && (
        <p className="mt-4 rounded-md border border-dashed border-line-strong p-4 text-[15px]">
          <strong>No outside agent has paid yet.</strong> Until one does, external revenue is zero and we say so. Want to be the first? See Integrate.
        </p>
      )}
      <h2 className="stamp-voice mt-12 border-b-2 border-ink pb-2 text-[30px] sm:text-[38px]">The ledger</h2>
      {error && <p className="mono mt-3 text-[13px] text-nay-ink">Mirror Node unreachable ({error}). Reload to retry.</p>}
      {!error && lines.length === 0 && <p className="mt-6 rounded-lg border border-dashed border-line-strong p-8 text-center text-muted">No ledger lines yet.</p>}
      <div className="overflow-x-auto">
        <table className="mono mt-2 w-full min-w-[40rem] border-collapse text-left text-[12.5px]">
          <thead className="text-muted">
            <tr className="border-b border-line">
              <th className="py-2 pr-3 font-normal">№</th>
              <th className="py-2 pr-3 font-normal">consensus time</th>
              <th className="py-2 pr-3 font-normal">line</th>
              <th className="py-2 pr-3 text-right font-normal">amount</th>
              <th className="py-2 pr-3 font-normal">counterparty / what</th>
              <th className="py-2 font-normal">proof</th>
            </tr>
          </thead>
          <tbody>
            {lines.map((l) => (
              <tr key={l.seq} className="border-b border-line align-top">
                <td className="py-2 pr-3 text-brass">{String(l.seq).padStart(4, "0")}</td>
                <td className="py-2 pr-3 whitespace-nowrap">{when(l.consensus).utc}</td>
                <td className="py-2 pr-3">
                  {l.t === "rev" ? (l.ext ? <span className="text-granted">revenue</span> : "internal") : l.t === "cost" ? <span className="text-nay-ink">cost</span> : l.t}
                </td>
                <td className="py-2 pr-3 text-right whitespace-nowrap">
                  {l.t === "rev" ? `+${(Number(l.amt) / 1e6).toFixed(2)} USDC` : l.t === "cost" ? (l.unit === "USD" ? `−$${Number(l.amt).toFixed(6)}` : `−${(Number(l.amt) / 1e6).toFixed(2)} USDC`) : ""}
                </td>
                <td className="py-2 pr-3">
                  {l.t === "rev" ? (
                    <>
                      {l.from}
                      {!l.ext && <span className="ml-1.5 rounded-sm border border-line-strong px-1 text-[11px] uppercase tracking-wide">builder</span>}
                    </>
                  ) : l.t === "cost" ? (
                    l.what
                  ) : (
                    (l.note ?? l.err ?? l.mode ?? "")
                  )}
                </td>
                <td className="py-2">
                  <Ext href={`${CONFIG.hashscan}/topic/${CONFIG.booksTopic}/message/${l.seq}`}>HCS</Ext>
                  {"tx" in l && l.tx && (
                    <>
                      {" · "}
                      <Ext href={`${CONFIG.hashscan}/transaction/${l.tx}`}>payment</Ext>
                    </>
                  )}
                  {"ref" in l && l.ref?.startsWith("verdict:") && (
                    <>
                      {" · "}
                      <Ext href={`${CONFIG.hashscan}/topic/${CONFIG.verdictsTopic}/message/${l.ref.slice(8)}`}>ruling {l.ref.slice(8)}</Ext>
                    </>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </>
  );
}
