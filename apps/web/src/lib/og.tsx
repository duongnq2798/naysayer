import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const OG_SIZE = { width: 1200, height: 630 };
export const OG_TYPE = "image/png";

const C = { bg: "#f4efe6", ink: "#17130f", muted: "#5c554a", nay: "#e5432d", granted: "#1f5e3a", brass: "#7a5c22" };

type Card = { eyebrow: string; lines: string[]; accent: string; stamp: string; stampColor?: "nay" | "granted" | "ink" };

/** One share card per page: one headline, one stamp, nothing else. */
export async function shareCard({ eyebrow, lines, accent, stamp, stampColor = "nay" }: Card) {
  const [stampFont, monoFont] = await Promise.all([readFile(join(process.cwd(), "assets/stamp-800.woff")), readFile(join(process.cwd(), "assets/mono-500.woff"))]);
  const sc = C[stampColor];
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: C.bg, padding: 28 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", border: `2px solid ${C.ink}`, padding: "40px 52px 38px", position: "relative" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", fontFamily: "Stamp", fontSize: 44, color: C.ink, letterSpacing: 1 }}>
              NAY<span style={{ color: C.nay }}>/</span>SAYER
            </div>
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 22, color: C.muted }}>naysayer.vercel.app</div>
          </div>
          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 23, color: C.brass, letterSpacing: 4, marginBottom: 14 }}>{eyebrow.toUpperCase()}</div>
            {lines.map((l) => (
              <div key={l} style={{ display: "flex", fontFamily: "Stamp", fontSize: 110, lineHeight: 0.97, color: C.ink }}>
                {l.toUpperCase()}
              </div>
            ))}
            <div style={{ display: "flex", fontFamily: "Stamp", fontSize: 110, lineHeight: 0.97, color: C.nay }}>{accent.toUpperCase()}</div>
          </div>
          <div style={{ display: "flex", fontFamily: "Mono", fontSize: 22, color: C.muted }}>Paid pre-trade rulings for AI agents</div>
          <div
            style={{
              position: "absolute",
              right: 54,
              bottom: 70,
              display: "flex",
              fontFamily: "Stamp",
              fontSize: stamp.length <= 3 ? 150 : 104,
              lineHeight: 1,
              color: sc,
              border: `9px solid ${sc}`,
              borderRadius: 16,
              padding: "6px 30px 0",
              transform: "rotate(-8deg)",
            }}
          >
            {stamp.toUpperCase()}
          </div>
        </div>
      </div>
    ),
    {
      ...OG_SIZE,
      fonts: [
        { name: "Stamp", data: stampFont, weight: 800, style: "normal" },
        { name: "Mono", data: monoFont, weight: 500, style: "normal" },
      ],
    },
  );
}
