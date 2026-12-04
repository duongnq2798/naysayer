import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Reason, reasonText, type ReasonName } from "@naysayer/core/reasons";
import { Ext } from "@/ui/page-head";
import { CONFIG, fetchBooks, fetchVerdict, isBuilder, isDemo, parseAction, when, type BookLine } from "@/lib/hcs";

export const revalidate = 30;

const NAME_BY_CODE = Object.fromEntries(Object.entries(Reason).map(([k, v]) => [v, k])) as Record<number, ReasonName>;
const pretty = (n: string) => n.replaceAll("_", " ").toLowerCase();
const pad = (n: number) => String(n).padStart(4, "0");

type Props = { params: Promise<{ seq: string }> };

async function load(seqRaw: string) {
  const seq = Number(seqRaw);
  if (!Number.isInteger(seq) || seq < 1) return null;
  return fetchVerdict(seq, { next: { revalidate: 30 } }).catch(() => null);
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const v = await load((await params).seq);
  if (!v) return { title: "Ruling not found · NAYSAYER" };
  const act = parseAction(v.a)?.text ?? "A motion";
  const outcome = v.g ? "Granted" : `Denied: ${pretty(v.rn)}`;
  return {
    title: `Ruling № ${pad(v.seq)} · ${outcome} · NAYSAYER`,
    description: `${act}. ${outcome}. Recorded on Hedera Consensus Service, message ${v.seq} of topic ${CONFIG.verdictsTopic}.`,
  };
}

export default async function Ruling({ params }: Props) {
  const v = await load((await params).seq);
  if (!v) notFound();
  const act = parseAction(v.a);
  const t = when(v.consensus);
  const builder = isBuilder(v.caller);
  const objections = v.c.length ? v.c : v.g ? [] : [v.r];
  const books: BookLine[] = await fetchBooks(100, { next: { revalidate: 30 } }).catch(() => []);
  const payment = books.find((b) => b.t === "rev" && b.ref === `verdict:${v.seq}`) as Extract<BookLine, { t: "rev" }> | undefined;
  const hasNext = !!(await fetchVerdict(v.seq + 1, { next: { revalidate: 15 } }).catch(() => null));
  const [model, vote] = v.crit.includes(":") ? v.crit.split(":") : [null, v.crit];

  return (
    <article className="py-10 sm:py-14">
      <p className="mono text-[13px] uppercase tracking-[0.14em] text-brass">
        Ruling № {pad(v.seq)} · <time dateTime={t.iso}>{t.utc}</time>
      </p>
      <div className="mt-3 grid items-center gap-6 sm:grid-cols-[1fr_auto]">
        <h1 className="stamp-voice text-[40px] sm:text-[68px]">{act ? act.text : "Motion filed"}</h1>
        <div className="justify-self-start sm:justify-self-end sm:pr-4">
          {v.g ? <span className="stamp stamp-granted stamp-voice text-[48px] sm:text-[60px]">Granted</span> : <span className="stamp stamp-voice text-[84px] sm:text-[112px]">Nay</span>}
        </div>
      </div>
      <p className="mt-5 max-w-[62ch] text-[19px] leading-relaxed">
        {v.g ? "Every check passed and the critic did not object." : reasonText[NAME_BY_CODE[v.r] ?? "CRITIC_REFUSED"]}
      </p>

      <h2 className="stamp-voice mt-10 border-b-2 border-ink pb-2 text-[28px] sm:text-[34px]">Objections</h2>
      {objections.length === 0 ? (
        <p className="mt-3 text-[16px] text-muted">None sustained.</p>
      ) : (
        <ul className="mt-2 list-none">
          {objections.map((c) => (
            <li key={c} className="border-b border-line py-3">
              <p className="text-[16px]">
                <strong className="text-nay-ink">Sustained: {pretty(NAME_BY_CODE[c] ?? `code ${c}`)}.</strong>{" "}
                <span className="text-muted">{reasonText[NAME_BY_CODE[c] ?? "CRITIC_REFUSED"]}</span>
              </p>
            </li>
          ))}
        </ul>
      )}
      {v.d && (
        <p className="mono mt-3 text-[13px]">
          <span className="text-muted">the numbers: </span>
          {v.d}
        </p>
      )}

      <h2 className="stamp-voice mt-10 border-b-2 border-ink pb-2 text-[28px] sm:text-[34px]">The critic</h2>
      <p className="mt-3 text-[16px]">
        {vote === "AGREE" && "The Claude critic agreed with the checks."}
        {vote === "DENY" && "The Claude critic denied this motion."}
        {vote === "skipped" && "The critic was not consulted: a hard rule already denied and there was no untrusted text to read."}
        {vote === "unavailable" && "The critic was unavailable. This ruling rests on the deterministic checks alone."}
        {vote === "invalid" && "The critic's answer could not be used. This ruling rests on the deterministic checks alone."}
        {model && <span className="text-muted"> Model: Claude {model}.</span>}
      </p>
      {v.cr ? (
        <blockquote className="mono mt-3 border-l-2 border-line-strong pl-4 text-[13.5px] leading-relaxed">
          {v.cr}
          <footer className="mt-1 text-[12px] text-muted">the critic’s own words, as recorded on the ledger (model output, not verified fact)</footer>
        </blockquote>
      ) : (
        <p className="mono mt-2 text-[12.5px] text-muted">No rationale is recorded on the ledger for this ruling{v.seq < 22 ? " (rulings before № 0022 did not store it)" : ""}.</p>
      )}

      <h2 className="stamp-voice mt-10 border-b-2 border-ink pb-2 text-[28px] sm:text-[34px]">The record</h2>
      <dl className="mono mt-2 text-[13px]">
        {(
          [
            ["ledger entry", <Ext key="l" href={`${CONFIG.hashscan}/topic/${CONFIG.verdictsTopic}/message/${v.seq}`}>{`Hedera Consensus Service · topic ${CONFIG.verdictsTopic} · message ${v.seq}`}</Ext>],
            ["consensus time", v.consensus],
            ["filed by", <>{v.caller}{isDemo(v.caller) ? " · a free demo motion from this site" : builder ? " · a builder account" : ""}</>],
            ["chain", v.chain],
            ["vault / gate", v.vault === "0x0000000000000000000000000000000000000000" ? "none (advisory ruling against the default mandate)" : v.vault],
            ["intent hash", v.ih],
            ["fee", payment ? <><Ext href={`${CONFIG.hashscan}/transaction/${payment.tx}`}>{`${Number(payment.amt) / 1e6} USDC, settled after the ledger entry`}</Ext>{payment.ext ? "" : " · paid by a builder account, not revenue"}</> : v.px.startsWith("0@") ? "none" : `${Number(v.px.split("@")[0]) / 1e6} USDC`],
            ...(v.a ? [["action (raw)", v.a] as [string, React.ReactNode]] : []),
          ] as [string, React.ReactNode][]
        ).map(([k, val]) => (
          <div key={k} className="grid gap-1 border-b border-line py-2.5 sm:grid-cols-[11rem_1fr]">
            <dt className="text-muted">{k}</dt>
            <dd className="break-all">{val}</dd>
          </div>
        ))}
      </dl>

      <nav aria-label="Other rulings" className="mt-10 flex flex-wrap justify-between gap-3 text-[15px]">
        {v.seq > 1 ? (
          <Link className="underline underline-offset-2" href={`/ruling/${v.seq - 1}`}>
            ← Ruling № {pad(v.seq - 1)}
          </Link>
        ) : (
          <span />
        )}
        <Link className="underline underline-offset-2" href="/">
          The docket
        </Link>
        {hasNext ? (
          <Link className="underline underline-offset-2" href={`/ruling/${v.seq + 1}`}>
            Ruling № {pad(v.seq + 1)} →
          </Link>
        ) : (
          <span className="text-muted">latest ruling</span>
        )}
      </nav>
    </article>
  );
}
