import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "NAYSAYER for agent builders: file a motion in 3 lines";

export default function Image() {
  return shareCard({ eyebrow: "For agent builders", lines: ["File a motion"], accent: "in 3 lines.", stamp: "Granted", stampColor: "granted" });
}
