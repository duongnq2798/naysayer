import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og";
import { fetchVerdict } from "@/lib/hcs";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "A NAYSAYER ruling recorded on Hedera";
export const revalidate = 3600;

/** The share card of one ruling, drawn from the ledger entry itself. */
export default async function Image({ params }: { params: Promise<{ seq: string }> }) {
  const seq = Number((await params).seq);
  const v = Number.isInteger(seq) && seq > 0 ? await fetchVerdict(seq).catch(() => null) : null;
  if (!v) return shareCard({ eyebrow: "Ruling not found", lines: ["No such"], accent: "ruling.", stamp: "?", stampColor: "ink" });
  // The last word of the reason is the accent line (short, so the stamp keeps its corner); the rest sits above it.
  const words = v.rn.replaceAll("_", " ").toLowerCase().split(" ");
  const last = words.pop() ?? "";
  const lines = v.g ? ["All objections", "overruled."] : ["Objection sustained:", ...(words.length ? [words.join(" ")] : [])];
  return shareCard({
    eyebrow: `Ruling #${String(v.seq).padStart(4, "0")} · on Hedera`,
    lines,
    accent: v.g ? "Granted." : `${last}.`,
    stamp: v.g ? "Granted" : "Nay",
    stampColor: v.g ? "granted" : "nay",
  });
}
