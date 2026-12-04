import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "NAYSAYER evidence: every claim is checkable";

export default function Image() {
  return shareCard({ eyebrow: "Evidence", lines: ["Every claim."], accent: "Checkable.", stamp: "Proven", stampColor: "granted" });
}
