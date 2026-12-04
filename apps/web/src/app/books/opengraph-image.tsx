import { OG_SIZE, OG_TYPE, shareCard } from "@/lib/og";

export const size = OG_SIZE;
export const contentType = OG_TYPE;
export const alt = "NAYSAYER public books: what it earned, what it cost";

export default function Image() {
  return shareCard({ eyebrow: "Public books", lines: ["What it earned."], accent: "What it cost.", stamp: "1¢", stampColor: "ink" });
}
