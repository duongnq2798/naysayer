"use client";

import { useEffect, useRef, useState } from "react";
import { Reason, reasonText, type ReasonName } from "@naysayer/core/reasons";
import { CONFIG, fetchVerdicts, isBuilder, parseAction, when, type Verdict } from "@/lib/hcs";

const NAME_BY_CODE = Object.fromEntries(Object.entries(Reason).map(([k, v]) => [v, k])) as Record<number, ReasonName>;
const pretty = (n: string) => n.replaceAll("_", " ").toLowerCase();

function Stamp({ granted }: { granted: boolean }) {
  return granted ? (
    <span className="stamp stamp-granted stamp-voice text-[26px] sm:text-[30px]">Granted</span>
  ) : (
    <span className="stamp stamp-voice text-[38px] sm:text-[46px]">Nay</span>
  );
}

function Motion({ v, isNew }: { v: Verdict; isNew: boolean }) {
  const [open, setOpen] = useState(false);
  const act = parseAction(v.a);
  const t = when(v.consensus);
  const builder = isBuilder(v.caller);
  const objections = v.c.length ? v.c : v.g ? [] : [v.r];
  return (
    <li className={`border-b border-line ${isNew ? "is-new" : ""}`}>
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        className="grid w-full grid-cols-[1fr_auto] items-center gap-x-4 gap-y-1 px-1 py-4 text-left hover:bg-surface sm:grid-cols-[5.5rem_1fr_auto] sm:px-3"
      >
        <div className="mono col-span-2 text-[13px] text-brass sm:col-span-1 sm:text-[15px]">
          <span className="text-muted">№</span> {String(v.seq).padStart(4, "0")}
        </div>
        <div className="min-w-0">
          <p className="text-[17px] font-medium leading-snug text-ink">
            {act ? act.text : "Motion filed (action not recorded for early rulings)"}
            {act?.unknownToken && <span className="mono ml-2 text-[13px] text-nay-ink">unlisted token {act.unknownToken}</span>}
          </p>
          <p className="mt-0.5 text-[14px] text-muted">
            {v.g ? (
              "All objections overruled."
            ) : (
              <>
                Objection sustained: <span className="font-medium text-nay-ink">{objections.map((c) => pretty(NAME_BY_CODE[c] ?? `code ${c}`)).join(" · ")}</span>
              </>
            )}
          </p>
          <p className="mono mt-1 text-[12px] text-muted">
            <time dateTime={t.iso}>{t.utc}</time> · filed by {v.caller}
            {builder && <span className="ml-1.5 rounded-sm border border-line-strong px-1 text-[11px] uppercase tracking-wide">builder</span>}
          </p>
        </div>
        <div className="justify-self-end pr-1">
          <Stamp granted={v.g} />
        </div>
      </button>
      {open && (
        <div className="mx-1 mb-4 rounded-md border border-line bg-surface p-4 text-[14px] sm:mx-3 sm:ml-[6.25rem]">
          <p className="text-ink">
            {v.g ? "Ruling: granted. Every check passed and the critic did not object." : `Ruling: denied. ${reasonText[NAME_BY_CODE[v.r] ?? "CRITIC_REFUSED"]}`}
          </p>
          <dl className="mono mt-3 grid grid-cols-1 gap-x-6 gap-y-1.5 text-[12.5px] sm:grid-cols-[8rem_1fr]">
            <dt className="text-muted">full ruling</dt>
            <dd>
              <a className="underline underline-offset-2" href={`/ruling/${v.seq}`}>
                open ruling № {String(v.seq).padStart(4, "0")} (shareable page)
              </a>
            </dd>
            <dt className="text-muted">record</dt>
            <dd>
              <a className="underline underline-offset-2" href={`${CONFIG.hashscan}/topic/${CONFIG.verdictsTopic}/message/${v.seq}`} target="_blank" rel="noreferrer">
                HCS {CONFIG.verdictsTopic} · message {v.seq}
              </a>
            </dd>
            <dt className="text-muted">consensus</dt>
            <dd>{v.consensus}</dd>
            <dt className="text-muted">intent hash</dt>
            <dd className="break-all">{v.ih}</dd>
            <dt className="text-muted">critic</dt>
            <dd>{v.crit}</dd>
            <dt className="text-muted">fee</dt>
            <dd>{v.px === "0@internal" ? "none (internal call)" : v.px === "0@demo" ? "none (free demo ruling filed from this site)" : `${Number(v.px.split("@")[0]) / 1e6} USDC (${v.px.split("@")[1]})`}{builder ? " · paid by a builder account, not revenue" : ""}</dd>
            {v.a && (
              <>
                <dt className="text-muted">action (raw)</dt>
                <dd className="break-all">{v.a}</dd>
              </>
            )}
          </dl>
        </div>
      )}
    </li>
  );
}

export type Live = { rows: Verdict[]; error?: string; fresh: Set<number> };

/** Polls the Mirror Node every 4 s. `fresh` holds the sequence numbers that arrived while the page was open. */
export function useLiveVerdicts(initial: Verdict[], initialError?: string): Live {
  const [rows, setRows] = useState(initial);
  const [error, setError] = useState<string | undefined>(initialError);
  const [fresh, setFresh] = useState<Set<number>>(new Set());
  const seen = useRef(new Set(initial.map((v) => v.seq)));

  useEffect(() => {
    let alive = true;
    const tick = async () => {
      try {
        const next = await fetchVerdicts(50, { cache: "no-store" });
        if (!alive) return;
        const added = next.filter((v) => !seen.current.has(v.seq)).map((v) => v.seq);
        added.forEach((s) => seen.current.add(s));
        if (added.length) setFresh(new Set(added));
        setRows(next);
        setError(undefined);
      } catch (e) {
        if (alive) setError((e as Error).message);
      }
    };
    const id = setInterval(tick, 4000);
    return () => {
      alive = false;
      clearInterval(id);
    };
  }, []);
  return { rows, error, fresh };
}

export function Docket({ rows, error, fresh }: Live) {
  const denied = rows.filter((v) => !v.g).length;
  return (
    <section aria-labelledby="docket-h">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink pb-2">
        <h2 id="docket-h" className="stamp-voice text-[34px] sm:text-[44px]">
          The docket
        </h2>
        <p className="mono text-[12.5px] text-muted" aria-live="polite">
          <span className="pulse-dot mr-1.5 inline-block h-2 w-2 rounded-full bg-nay align-middle" aria-hidden />
          live · {rows.length} rulings shown · {denied} denied · {rows.length - denied} granted
        </p>
      </div>
      {error && (
        <p role="status" className="mono mt-3 rounded border border-line-strong bg-surface px-3 py-2 text-[13px] text-nay-ink">
          Mirror Node unreachable ({error}). Showing the last rulings we read; retrying every 4 s.
        </p>
      )}
      {rows.length === 0 && !error ? (
        <div className="mt-6 rounded-lg border border-dashed border-line-strong p-8 text-center">
          <p className="text-[18px] font-medium">No rulings yet in this window.</p>
          <p className="mt-1 text-muted">The docket fills as agents file motions. See Integrate to file one.</p>
        </div>
      ) : (
        <ol className="list-none">
          {rows.map((v) => (
            <Motion key={v.seq} v={v} isNew={fresh.has(v.seq)} />
          ))}
        </ol>
      )}
    </section>
  );
}
