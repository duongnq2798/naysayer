import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "NAYSAYER cases: five well-known losses and the same request ruled on testnet";

export default function Image() {
  return shareCard({ eyebrow: "Cases", lines: ["Five losses."], accent: "One question.", stamp: "Nay" });
}
