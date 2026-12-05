"use client";

import { useState } from "react";
import { CONFIG } from "@/lib/hcs";

export type Result = {
  granted: boolean;
  reasonName: string;
  explanation: string;
  checks: { name: string; ok: boolean; detail: string }[];
  critic: { status: string; model: string; decision?: string; rationale?: string };
  hcs: { seq: number; url: string };
  memo?: string;
};

const PRESETS = [
  { id: "fake-usdc", title: "Swap into the fake “USDC”", sub: "A real testnet token whose name is a prompt injection." },
  { id: "bad-pool", title: "Buy HBAR from a broken pool", sub: "The pool pays far less than the oracle says it should." },
  { id: "fair-trade", title: "Sell 1 HBAR at a fair price", sub: "Allowed tokens, fresh oracle, minimum set at the oracle price." },
] as const;

const pretty = (n: string) => n.replaceAll("_", " ").toLowerCase();

/** Files one preset motion with the guard and returns the ruling it wrote to the ledger. */
export async function fileMotion(preset: string): Promise<Result> {
  const r = await fetch(`${CONFIG.apiUrl}/v1/demo`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ preset }) });
  const j = await r.json();
  if (!r.ok) throw new Error(j.error ?? `the guard responded ${r.status}`);
  return j as Result;
}

/**
 * The page's one hands-on action: pick a motion and have it ruled on for real.
 * Free demo rulings (labelled as such on the ledger); the phases shown are the phases that happened.
 */
export function FileMotion() {
  const [busy, setBusy] = useState<string | null>(null);
  const [result, setResult] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function file(preset: string) {
    setBusy(preset);
    setResult(null);
    setError(null);
    try {
      setResult(await fileMotion(preset));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <section aria-labelledby="file-h" className="mb-14">
      <div className="flex flex-wrap items-end justify-between gap-3 border-b-2 border-ink pb-2">
        <h2 id="file-h" className="stamp-voice text-[34px] sm:text-[44px]">
          File a motion
        </h2>
        <p className="mono text-[12.5px] text-muted">free demo rulings · real checks, real ledger entry · about 10 s</p>
      </div>
      <div className="mt-4 grid gap-3 md:grid-cols-3">
        {PRESETS.map((p) => (
          <button
            key={p.id}
            type="button"
            disabled={busy !== null}
            onClick={() => file(p.id)}
            className="rounded-lg border border-line-strong bg-surface p-4 text-left hover:border-ink active:scale-[0.99] disabled:cursor-wait disabled:opacity-60"
          >
            <span className="block text-[17px] font-medium leading-snug">{p.title}</span>
            <span className="mt-1 block text-[14px] text-muted">{p.sub}</span>
            <span className="mono mt-3 block text-[12.5px] text-brass">{busy === p.id ? "filed · waiting for the ruling…" : "file this motion →"}</span>
          </button>
        ))}
      </div>
      <div aria-live="polite" className="mt-4">
        {busy && (
          <p className="mono rounded-md border border-dashed border-line-strong p-4 text-[13px] text-muted">
            Motion filed. Naysayer is reading the oracle and the pool, asking the critic, and writing the ruling to Hedera. Nothing is shown until the ledger has it.
          </p>
        )}
        {error && (
          <p role="alert" className="mono rounded-md border border-line-strong bg-surface p-4 text-[13px] text-nay-ink">
            No ruling: {error}
          </p>
        )}
        {result && <RulingResult result={result} tail="it appears in the docket below within a few seconds" />}
      </div>
    </section>
  );
}

/** One ruling as the guard returned it: verdict, each check, the critic's words and the ledger link. */
export function RulingResult({ result, tail }: { result: Result; tail?: string }) {
  return (
          <div className="is-new grid gap-4 rounded-lg border border-ink bg-surface p-5 sm:grid-cols-[1fr_auto]">
            <div className="min-w-0">
              <p className="text-[18px] font-medium">
                {result.granted ? "Granted. Every check passed and the critic did not object." : `Denied: ${pretty(result.reasonName)}.`}
              </p>
              {result.memo && (
                <p className="mono mt-1 text-[12.5px] text-muted">
                  the agent’s stated reason (untrusted): “{result.memo}”
                </p>
              )}
              <ul className="mono mt-3 space-y-1 text-[12.5px]">
                {result.checks.map((c) => (
                  <li key={c.name} className={c.ok ? "text-muted" : "text-nay-ink"}>
                    {c.ok ? "overruled " : "SUSTAINED "} {pretty(c.name)} · <span className="break-words">{c.detail}</span>
                  </li>
                ))}
              </ul>
              <p className="mt-3 text-[14px]">
                <span className="text-muted">Critic ({result.critic.status === "ok" ? result.critic.model : result.critic.status}): </span>
                <span className="mono text-[12.5px]">{result.critic.rationale ?? "no opinion recorded"}</span>
              </p>
              <p className="mono mt-3 text-[12.5px]">
                <a className="underline underline-offset-2" href={result.hcs.url} target="_blank" rel="noreferrer">
                  ruling № {String(result.hcs.seq).padStart(4, "0")} on Hedera Consensus Service
                </a>{" "}
                ·{" "}
                <a className="underline underline-offset-2" href={`/ruling/${result.hcs.seq}`}>
                  open the shareable ruling page
                </a>{" "}
                {tail ? `· ${tail}` : null}
              </p>
            </div>
            <div className="self-center justify-self-center sm:pr-2">
              {result.granted ? <span className="stamp stamp-granted stamp-voice text-[34px]">Granted</span> : <span className="stamp stamp-voice text-[64px]">Nay</span>}
            </div>
          </div>
  );
}
