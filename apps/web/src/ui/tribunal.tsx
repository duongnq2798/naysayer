"use client";

import type { Verdict } from "@/lib/hcs";

/**
 * The Tribunal: the product's emblem, drawn from live data.
 *  - The scales tilt by the real share of denied vs granted rulings (left pan = NAY, right pan = GRANTED).
 *  - Each weight in a pan is one of the latest rulings; a new ruling drops a weight in.
 *  - The eye watches: its iris takes the colour of the latest ruling and it blinks when a ruling arrives.
 *  - The seal's ring turns slowly. Nothing here is decorative data: no ruling, no weight.
 */
const CX = 260;
const PIVOT_Y = 236;
const ARM = 132;
const MAX_TILT = 13; // degrees
const RAYS = Array.from({ length: 72 }, (_, i) => i);
// Rounded so server and client render identical attribute strings (no hydration mismatch).
const r2d = (n: number) => Math.round(n * 100) / 100;

function Pan({ x, y, count, kind, drop }: { x: number; y: number; count: number; kind: "nay" | "granted"; drop: boolean }) {
  const shown = Math.min(count, 8);
  const color = kind === "nay" ? "var(--nay)" : "var(--granted)";
  return (
    <g style={{ transform: `translate(${x}px, ${y}px)`, transition: "transform 720ms cubic-bezier(0.16, 1, 0.3, 1)" }}>
      {/* chains */}
      <path d="M0 0 L-44 74 M0 0 L44 74 M0 0 L0 74" stroke="var(--ink)" strokeWidth="1.2" fill="none" opacity="0.75" />
      {/* weights: one per ruling (latest 8) */}
      {Array.from({ length: shown }, (_, i) => {
        const row = Math.floor(i / 4);
        const col = i % 4;
        const isNewest = drop && i === shown - 1;
        return (
          <rect
            key={`${kind}-${i}-${isNewest ? count : 0}`}
            className={isNewest ? "weight-drop" : undefined}
            x={-38 + col * 20}
            y={56 - row * 15}
            width="16"
            height="12"
            rx="2"
            fill={color}
          />
        );
      })}
      {/* dish */}
      <path d="M-56 74 Q0 112 56 74 Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2" />
      <path d="M-56 74 L56 74" stroke="var(--ink)" strokeWidth="2.5" strokeLinecap="round" />
    </g>
  );
}

export function Tribunal({ rows, fresh }: { rows: Verdict[]; fresh: Set<number> }) {
  const denied = rows.filter((v) => !v.g).length;
  const granted = rows.length - denied;
  const total = rows.length || 1;
  // Left (NAY) heavier -> the left arm goes down -> counter-clockwise -> negative SVG rotation.
  const tilt = r2d(-MAX_TILT * ((denied - granted) / total));
  const rad = (tilt * Math.PI) / 180;
  const lx = r2d(CX - ARM * Math.cos(rad));
  const ly = r2d(PIVOT_Y - ARM * Math.sin(rad));
  const rx = r2d(CX + ARM * Math.cos(rad));
  const ry = r2d(PIVOT_Y + ARM * Math.sin(rad));
  const latest = rows[0];
  const latestIsNew = !!latest && fresh.has(latest.seq);
  const iris = !latest ? "var(--muted)" : latest.g ? "var(--granted)" : "var(--nay)";

  return (
    <figure className="mx-auto w-full max-w-[30rem]">
      <svg viewBox="0 0 520 520" role="img" aria-labelledby="tribunal-t tribunal-d" className="h-auto w-full">
        <title id="tribunal-t">The tribunal</title>
        <desc id="tribunal-d">
          {`A balance scale under a watching eye. Of the latest ${rows.length} rulings, ${denied} were denied and ${granted} granted, so the scale tips toward ${
            denied === granted ? "neither side" : denied > granted ? "denied" : "granted"
          }.`}
        </desc>
        <defs>
          <path id="seal-ring" d="M260 260 m-232 0 a232 232 0 1 1 464 0 a232 232 0 1 1 -464 0" />
        </defs>

        {/* seal: turning ring of text, engraved rays */}
        <g className="seal-turn" style={{ transformOrigin: "260px 260px" }}>
          <text className="mono" fontSize="12.5" letterSpacing="4.6" fill="var(--brass)">
            <textPath href="#seal-ring">THE LLM PROPOSES · THE CONTRACT DECIDES · THE LEDGER REMEMBERS · THE LLM PROPOSES · THE CONTRACT DECIDES · THE LEDGER REMEMBERS ·</textPath>
          </text>
        </g>
        <circle cx={CX} cy="260" r="214" fill="none" stroke="var(--ink)" strokeWidth="1.5" />
        <circle cx={CX} cy="260" r="208" fill="none" stroke="var(--line-strong)" strokeWidth="0.75" />
        <g className="rays" stroke="var(--ink)" strokeLinecap="round">
          {RAYS.map((i) => {
            const a = (i / RAYS.length) * Math.PI * 2;
            const long = i % 2 === 0;
            const r1 = long ? 96 : 118;
            const r2 = 200;
            return (
              <line
                key={i}
                x1={r2d(CX + r1 * Math.cos(a))}
                y1={r2d(150 + r1 * Math.sin(a) * 0.9)}
                x2={r2d(CX + r2 * Math.cos(a))}
                y2={r2d(260 + r2 * Math.sin(a))}
                strokeWidth={long ? 0.9 : 0.5}
                opacity={long ? 0.16 : 0.1}
              />
            );
          })}
        </g>

        {/* the eye */}
        <g key={latest?.seq ?? 0} className={latestIsNew ? "eye-blink" : undefined} style={{ transformOrigin: "260px 150px" }}>
          <path d="M184 150 Q260 92 336 150 Q260 208 184 150 Z" fill="var(--surface)" stroke="var(--ink)" strokeWidth="2.5" strokeLinejoin="round" />
          <g className="eye-drift">
            <circle cx={CX} cy="150" r="27" fill="none" stroke="var(--ink)" strokeWidth="2" />
            <circle cx={CX} cy="150" r="20" fill={iris} style={{ transition: "fill 420ms" }} />
            <circle cx={CX} cy="150" r="8" fill="var(--ink)" />
            <circle cx={CX + 6} cy="143" r="3" fill="var(--surface)" />
          </g>
          <path d="M184 150 Q260 92 336 150" fill="none" stroke="var(--ink)" strokeWidth="4" strokeLinecap="round" />
        </g>

        {/* the scales */}
        <path d={`M${CX} ${PIVOT_Y - 26} L${CX} 418`} stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
        <path d="M206 440 L314 440 L296 418 L224 418 Z" fill="var(--ink)" />
        <path d="M190 452 L330 452" stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
        <g style={{ transform: `rotate(${tilt}deg)`, transformOrigin: `${CX}px ${PIVOT_Y}px`, transition: "transform 720ms cubic-bezier(0.16, 1, 0.3, 1)" }}>
          <path d={`M${CX - ARM} ${PIVOT_Y} L${CX + ARM} ${PIVOT_Y}`} stroke="var(--ink)" strokeWidth="5" strokeLinecap="round" />
          <circle cx={CX - ARM} cy={PIVOT_Y} r="5" fill="var(--ink)" />
          <circle cx={CX + ARM} cy={PIVOT_Y} r="5" fill="var(--ink)" />
        </g>
        <circle cx={CX} cy={PIVOT_Y} r="9" fill="var(--bg)" stroke="var(--ink)" strokeWidth="3" />
        <Pan x={lx} y={ly} count={denied} kind="nay" drop={latestIsNew && !!latest && !latest.g} />
        <Pan x={rx} y={ry} count={granted} kind="granted" drop={latestIsNew && !!latest && latest.g} />
      </svg>
      <figcaption className="mono -mt-2 flex justify-between px-6 text-[12px] text-muted sm:px-10">
        <span>
          <span className="text-nay-ink">NAY</span> × {denied}
        </span>
        <span>latest {rows.length} rulings</span>
        <span>
          <span className="text-granted">GRANTED</span> × {granted}
        </span>
      </figcaption>
    </figure>
  );
}
