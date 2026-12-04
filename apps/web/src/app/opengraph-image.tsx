import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "NAYSAYER: should your agent do this, right now?";

export default function Image() {
  return shareCard({ eyebrow: "The agent that gets paid to say no", lines: ["Should your agent", "do this,"], accent: "right now?", stamp: "Nay", stampColor: "nay" });
}
