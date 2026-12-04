"use client";

import Link from "next/link";
import { Docket, useLiveVerdicts } from "@/ui/docket";
import { Tribunal } from "@/ui/tribunal";
import { FileMotion } from "@/ui/file-motion";
import { CONFIG, type Verdict } from "@/lib/hcs";

export function HomeLive({ initial, initialError, extRev, intRev }: { initial: Verdict[]; initialError?: string; extRev: number; intRev: number }) {
  const live = useLiveVerdicts(initial, initialError);
  const { rows } = live;
  const total = rows[0]?.seq ?? 0; // newest sequence number = rulings ever recorded
  const deniedShare = rows.length ? Math.round((rows.filter((v) => !v.g).length / rows.length) * 100) : 0;
  const stats = [
    { k: "rulings on the ledger", v: String(total), sub: `HCS topic ${CONFIG.verdictsTopic}` },
    { k: "denied", v: `${deniedShare}%`, sub: `of the last ${rows.length}` },
    { k: "price per ruling", v: "$0.01", sub: "USDC over x402" },
    { k: "external revenue", v: `$${extRev.toFixed(2)}`, sub: `+ $${intRev.toFixed(2)} internal, not counted` },
  ];
  return (
    <>
      <section className="grid items-center gap-6 py-10 sm:py-14 lg:grid-cols-[1.2fr_1fr] lg:gap-10">
        <div>
          <p className="mono text-[13px] uppercase tracking-[0.14em] text-brass">The agent that gets paid to say no</p>
          <h1 className="stamp-voice mt-3 text-[52px] sm:text-[84px] lg:text-[96px]">
            Should your agent do this, <span className="text-nay">right now?</span>
          </h1>
          <p className="mt-5 max-w-[58ch] text-[19px] leading-relaxed text-ink">
            A trading agent pays one cent and asks. Naysayer checks the oracle, the pool, the mandate and the token IDs, lets a Claude critic tighten the answer, and writes
            the ruling to a public ledger <em>before</em> it takes the money. A vault contract then enforces it.
          </p>
          <div className="mt-7 flex flex-col gap-3 sm:flex-row">
            <a href="#file-h" className="rounded-full bg-ink px-6 py-3 text-center text-[16px] font-medium text-bg active:scale-[0.98]">
              File a motion now
            </a>
            <Link href="/integrate" className="rounded-full border border-line-strong px-6 py-3 text-center text-[16px] font-medium text-ink hover:bg-surface active:scale-[0.98]">
              Use it from your agent
            </Link>
          </div>
        </div>
        <Tribunal rows={rows} fresh={live.fresh} />
      </section>
      <dl className="mb-12 grid grid-cols-2 gap-px overflow-hidden rounded-lg border border-line bg-line lg:grid-cols-4">
        {stats.map((s) => (
          <div key={s.k} className="bg-surface p-4 sm:p-5">
            <dt className="text-[13px] text-muted">{s.k}</dt>
            <dd className="stamp-voice mt-1 text-[40px] sm:text-[52px]">{s.v}</dd>
            <dd className="mono mt-1 text-[11.5px] text-muted">{s.sub}</dd>
          </div>
        ))}
      </dl>
      <FileMotion />
      <Docket {...live} />
    </>
  );
}
