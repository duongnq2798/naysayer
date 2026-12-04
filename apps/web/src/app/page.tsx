import Link from "next/link";
import { Docket } from "@/ui/docket";
import { CONFIG, fetchBooks, fetchVerdicts, type BookLine, type Verdict } from "@/lib/hcs";

export const revalidate = 5;

export default async function Home() {
  let verdicts: Verdict[] = [];
  let books: BookLine[] = [];
  let error: string | undefined;
  try {
    [verdicts, books] = await Promise.all([fetchVerdicts(50, { next: { revalidate: 5 } }), fetchBooks(100, { next: { revalidate: 5 } })]);
  } catch (e) {
    error = (e as Error).message;
  }
  const total = verdicts[0]?.seq ?? 0; // newest sequence number = rulings ever recorded
  const deniedShare = verdicts.length ? Math.round((verdicts.filter((v) => !v.g).length / verdicts.length) * 100) : 0;
  const extRev = books.reduce((s, b) => (b.t === "rev" && b.ext ? s + Number(b.amt) : s), 0) / 1e6;
  const intRev = books.reduce((s, b) => (b.t === "rev" && !b.ext ? s + Number(b.amt) : s), 0) / 1e6;

  return (
    <>
      <section className="grid gap-8 py-10 sm:py-16 lg:grid-cols-[1.25fr_1fr] lg:items-end">
        <div>
          <p className="mono text-[13px] uppercase tracking-[0.14em] text-brass">The agent that gets paid to say no</p>
          <h1 className="stamp-voice mt-3 text-[52px] sm:text-[84px] lg:text-[104px]">
            Should your agent do this, <span className="text-nay">right now?</span>
          </h1>
          <p className="mt-5 max-w-[58ch] text-[19px] leading-relaxed text-ink">
            A trading agent pays one cent and asks. Naysayer checks the oracle, the pool, the mandate and the token IDs, lets a Claude critic tighten the answer, and writes
            the ruling to a public ledger <em>before</em> it takes the money. A vault contract then enforces it.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <Link href="/integrate" className="rounded-full bg-ink px-6 py-3 text-center text-[16px] font-medium text-bg active:scale-[0.98]">
              File a motion in 3 lines of code
            </Link>
            <Link href="/evidence" className="rounded-full border border-line-strong px-6 py-3 text-center text-[16px] font-medium text-ink hover:bg-surface active:scale-[0.98]">
              See the evidence
            </Link>
          </div>
        </div>
        <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line">
          {[
            { k: "rulings on the ledger", v: String(total), sub: `HCS topic ${CONFIG.verdictsTopic}` },
            { k: "denied", v: `${deniedShare}%`, sub: `of the last ${verdicts.length}` },
            { k: "price per ruling", v: "$0.01", sub: "USDC over x402" },
            { k: "external revenue", v: `$${extRev.toFixed(2)}`, sub: `+ $${intRev.toFixed(2)} internal, not counted` },
          ].map((s) => (
            <div key={s.k} className="bg-surface p-4 sm:p-5">
              <dt className="text-[13px] text-muted">{s.k}</dt>
              <dd className="stamp-voice mt-1 text-[40px] sm:text-[52px]">{s.v}</dd>
              <dd className="mono mt-1 text-[11.5px] text-muted">{s.sub}</dd>
            </div>
          ))}
        </dl>
      </section>
      <Docket initial={verdicts} initialError={error} />
    </>
  );
}
