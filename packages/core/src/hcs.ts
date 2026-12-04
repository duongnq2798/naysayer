import { z } from "zod";

/** HCS message schemas (docs/SPEC.md §6). Each message must fit one 1,024-byte chunk. */
export const MAX_HCS_BYTES = 1024;

export const VerdictMsg = z.object({
  v: z.literal(1),
  t: z.literal("verdict"),
  id: z.string(),
  ih: z.string(), // intent hash
  chain: z.string(),
  vault: z.string(),
  caller: z.string(), // payer account, or "internal"
  g: z.boolean(), // granted
  r: z.number().int(), // reason code
  rn: z.string(), // reason name
  c: z.array(z.number().int()), // all failing codes
  crit: z.string(), // e.g. "haiku:AGREE", "unavailable"
  a: z.string().max(160).optional(), // action summary, e.g. "SWAP 0.0.15058>0.0.5449 in=200000000 min=96000"
  cr: z.string().max(300).optional(), // the critic's rationale, as written (untrusted model text)
  d: z.string().max(200).optional(), // detail of the first failing check (numbers the ruling was based on)
  px: z.string(), // price, "10000@0.0.429274"
  ts: z.number().int(),
});
export type VerdictMsg = z.infer<typeof VerdictMsg>;

export const BooksMsg = z.discriminatedUnion("t", [
  z.object({
    v: z.literal(1),
    t: z.literal("rev"),
    amt: z.string(),
    asset: z.string(),
    from: z.string(),
    ext: z.boolean(), // false = our own account; never counted as revenue
    tx: z.string().optional(),
    ref: z.string().optional(),
    note: z.string().optional(),
  }),
  z.object({
    v: z.literal(1),
    t: z.literal("cost"),
    amt: z.string(),
    asset: z.string().optional(),
    unit: z.string().optional(),
    to: z.string().optional(),
    what: z.string(),
    tx: z.string().optional(),
    ref: z.string().optional(),
  }),
  z.object({ v: z.literal(1), t: z.literal("mode"), mode: z.string(), note: z.string().optional() }),
  z.object({ v: z.literal(1), t: z.literal("hello"), note: z.string() }),
  z.object({ v: z.literal(1), t: z.literal("settle_failed"), ref: z.string(), from: z.string().optional(), err: z.string() }),
]);
export type BooksMsg = z.infer<typeof BooksMsg>;

export function encodeHcs(msg: unknown): string {
  const s = JSON.stringify(msg);
  if (Buffer.byteLength(s, "utf8") > MAX_HCS_BYTES) throw new Error(`HCS message too large (${s.length} bytes)`);
  return s;
}
