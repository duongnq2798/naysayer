import { ImageResponse } from "next/og";
import { readFile } from "node:fs/promises";
import { join } from "node:path";

export const dynamic = "force-static";

const C = { bg: "#f4efe6", ink: "#17130f", muted: "#5c554a", nay: "#e5432d", brass: "#7a5c22", line: "#8a8172" };

/** Social banner (1600x900, 16:9): one question, one stamp, and where it was built. */
export async function GET() {
  const [stamp, mono] = await Promise.all([readFile(join(process.cwd(), "assets/stamp-800.woff")), readFile(join(process.cwd(), "assets/mono-500.woff"))]);
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", background: C.bg, padding: 36 }}>
        <div style={{ flex: 1, display: "flex", flexDirection: "column", justifyContent: "space-between", border: `3px solid ${C.ink}`, padding: "50px 68px 44px", position: "relative" }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
            <div style={{ display: "flex", fontFamily: "Stamp", fontSize: 60, color: C.ink, letterSpacing: 1 }}>
              NAY<span style={{ color: C.nay }}>/</span>SAYER
            </div>
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 26, color: C.muted }}>ETHGlobal Agentic Markets 2026</div>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 30, color: C.brass, letterSpacing: 6, marginBottom: 18 }}>THE AGENT THAT GETS PAID TO SAY NO</div>
            <div style={{ display: "flex", fontFamily: "Stamp", fontSize: 158, lineHeight: 0.96, color: C.ink }}>SHOULD YOUR AGENT</div>
            <div style={{ display: "flex", fontFamily: "Stamp", fontSize: 158, lineHeight: 0.96, color: C.ink }}>DO THIS,</div>
            <div style={{ display: "flex", fontFamily: "Stamp", fontSize: 158, lineHeight: 0.96, color: C.nay }}>RIGHT NOW?</div>
          </div>

          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "flex-end" }}>
            <div style={{ display: "flex", flexDirection: "column", fontFamily: "Mono", fontSize: 26, color: C.ink }}>
              <div style={{ display: "flex" }}>One cent. A ruling on a public ledger, before the trade.</div>
              <div style={{ display: "flex", color: C.muted, marginTop: 8 }}>naysayer.vercel.app · npm i naysayer · naysayer.eth</div>
            </div>
            <div style={{ display: "flex", fontFamily: "Mono", fontSize: 24, color: C.muted, borderTop: `2px solid ${C.line}`, paddingTop: 10 }}>Hedera · ENS · Tachi</div>
          </div>

          <div
            style={{
              position: "absolute",
              right: 78,
              top: 388,
              display: "flex",
              fontFamily: "Stamp",
              fontSize: 230,
              lineHeight: 1,
              color: C.nay,
              border: `13px solid ${C.nay}`,
              borderRadius: 24,
              padding: "8px 44px 0",
              transform: "rotate(-8deg)",
            }}
          >
            NAY
          </div>
        </div>
      </div>
    ),
    { width: 1600, height: 900, fonts: [{ name: "Stamp", data: stamp, weight: 800, style: "normal" }, { name: "Mono", data: mono, weight: 500, style: "normal" }] },
  );
}
