import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "NAYSAYER docs: how a ruling is made";

export default function Image() {
  return shareCard({ eyebrow: "Documentation", lines: ["How a ruling"], accent: "is made.", stamp: "Docs", stampColor: "ink" });
}
