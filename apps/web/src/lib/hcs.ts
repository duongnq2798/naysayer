import { HEDERA_TESTNET } from "@naysayer/core/hedera";

/** Public IDs (deployments/hedera-testnet.json). Overridable for another deployment. */
export const CONFIG = {
  mirror: HEDERA_TESTNET.mirror,
  hashscan: HEDERA_TESTNET.hashscan,
  verdictsTopic: process.env.NEXT_PUBLIC_VERDICTS_TOPIC ?? "0.0.11727107",
  booksTopic: process.env.NEXT_PUBLIC_BOOKS_TOPIC ?? "0.0.11727108",
  vaultId: process.env.NEXT_PUBLIC_VAULT_ID ?? "0.0.11731441",
  vaultAddress: process.env.NEXT_PUBLIC_VAULT_ADDRESS ?? "0x0ad092f2098a4375e29e10546c2aefee1236f96c",
  vaultV1Id: "0.0.11727096",
  bondId: "0.0.11731452",
  bondAddress: "0x8d7d9648281c4b3922b681633de3c8292287aa4e",
  signer: "0xd908646b42a8F77430c1E538Bf8C5cBa4C61Ac94",
  naysayerAccount: "0.0.11699103",
  /** Accounts we own. Their payments are internal and never revenue. */
  builderAccounts: ["0.0.11699103", "0.0.11699113", "0.0.11699114"],
  apiUrl: process.env.NEXT_PUBLIC_API_URL ?? "https://naysayer-api.vercel.app",
} as const;

export type Verdict = {
  seq: number;
  consensus: string; // "seconds.nanos"
  id: string;
  ih: string;
  chain: string;
  vault: string;
  caller: string;
  g: boolean;
  r: number;
  rn: string;
  c: number[];
  crit: string;
  a?: string;
  cr?: string;
  d?: string;
  px: string;
};

export type BookLine = { seq: number; consensus: string } & (
  | { t: "rev"; amt: string; asset: string; from: string; ext: boolean; tx?: string; ref?: string; note?: string }
  | { t: "cost"; amt: string; asset?: string; unit?: string; to?: string; what: string; tx?: string; ref?: string }
  | { t: "hello" | "mode" | "settle_failed"; note?: string; ref?: string; err?: string; mode?: string }
);

type MirrorMsg = { sequence_number: number; consensus_timestamp: string; message: string };

function decode(b64: string): unknown {
  try {
    const bin = typeof atob === "function" ? atob(b64) : Buffer.from(b64, "base64").toString("binary");
    const bytes = Uint8Array.from(bin, (c) => c.charCodeAt(0));
    return JSON.parse(new TextDecoder().decode(bytes));
  } catch {
    return null;
  }
}

async function topic(topicId: string, limit: number, init?: RequestInit): Promise<{ m: MirrorMsg; j: any }[]> {
  const r = await fetch(`${CONFIG.mirror}/api/v1/topics/${topicId}/messages?order=desc&limit=${limit}`, init);
  if (!r.ok) throw new Error(`Mirror Node responded ${r.status}`);
  const body = (await r.json()) as { messages: MirrorMsg[] };
  return body.messages.map((m) => ({ m, j: decode(m.message) })).filter((x) => x.j && typeof x.j === "object");
}

export async function fetchVerdicts(limit = 50, init?: RequestInit): Promise<Verdict[]> {
  return (await topic(CONFIG.verdictsTopic, limit, init))
    .filter((x) => x.j.t === "verdict")
    .map(({ m, j }) => ({ ...j, seq: m.sequence_number, consensus: m.consensus_timestamp }) as Verdict);
}

export async function fetchBooks(limit = 100, init?: RequestInit): Promise<BookLine[]> {
  return (await topic(CONFIG.booksTopic, limit, init)).map(({ m, j }) => ({ ...j, seq: m.sequence_number, consensus: m.consensus_timestamp }) as BookLine);
}

export const isDemo = (caller: string) => caller.startsWith("demo");
export const isBuilder = (caller: string) => caller.startsWith("internal") || caller.startsWith("demo") || (CONFIG.builderAccounts as readonly string[]).includes(caller);

export function when(consensus: string): { iso: string; utc: string } {
  const d = new Date(Number(consensus.split(".")[0]) * 1000);
  return { iso: d.toISOString(), utc: d.toISOString().slice(0, 19).replace("T", " ") + " UTC" };
}

const TOKENS: Record<string, { sym: string; dec: number }> = {
  "0.0.15058": { sym: "WHBAR", dec: 8 },
  "0.0.5449": { sym: "USDC", dec: 6 },
  "0.0.429274": { sym: "USDC (Circle)", dec: 6 },
};

/** Parses the compact action summary. Unknown tokens keep their raw ID: we never show an issuer's chosen name as fact. */
export function parseAction(a?: string) {
  if (!a) return null;
  const swap = /^SWAP (\S+)>(\S+) in=(\d+) min=(\d+)$/.exec(a);
  const xfer = /^TRANSFER (\S+) in=(\d+) to=(\S+)$/.exec(a);
  if (xfer) return { text: `Transfer ${xfer[2]} units of ${xfer[1]!.slice(0, 10)}… to ${xfer[3]!.slice(0, 10)}…`, unknownToken: null as string | null };
  if (!swap) return { text: a, unknownToken: null as string | null };
  const [, tin, tout, amt] = swap as unknown as [string, string, string, string];
  const ti = TOKENS[tin];
  const to = TOKENS[tout];
  const amount = ti ? (Number(amt) / 10 ** ti.dec).toString() : amt;
  return {
    text: `Swap ${amount} ${ti ? ti.sym : tin} for ${to ? to.sym : tout}`,
    unknownToken: !to ? tout : !ti ? tin : null,
  };
}

/**
 * Network fees Naysayer's own account has paid on Hedera (every HCS write, deploy and config call), straight from the
 * Mirror Node. These are on-chain costs anyone can check on HashScan; nothing is estimated.
 */
export async function fetchNetworkFees(init?: RequestInit): Promise<{ tinybar: number; count: number; complete: boolean }> {
  let url: string | null = `/api/v1/transactions?account.id=${CONFIG.naysayerAccount}&limit=100&order=desc`;
  let tinybar = 0;
  let count = 0;
  let pages = 0;
  while (url && pages < 6) {
    const r: Response = await fetch(`${CONFIG.mirror}${url}`, init);
    if (!r.ok) throw new Error(`Mirror Node responded ${r.status}`);
    const j = (await r.json()) as { transactions: { transaction_id: string; charged_tx_fee: number }[]; links: { next: string | null } };
    for (const t of j.transactions) {
      if (t.transaction_id.startsWith(`${CONFIG.naysayerAccount}-`)) {
        tinybar += t.charged_tx_fee; // only transactions this account paid for
        count++;
      }
    }
    url = j.links.next;
    pages++;
  }
  return { tinybar, count, complete: !url };
}

export async function fetchVerdict(seq: number, init?: RequestInit): Promise<Verdict | null> {
  const r = await fetch(`${CONFIG.mirror}/api/v1/topics/${CONFIG.verdictsTopic}/messages/${seq}`, init);
  if (r.status === 404) return null;
  if (!r.ok) throw new Error(`Mirror Node responded ${r.status}`);
  const m = (await r.json()) as MirrorMsg;
  const j = decode(m.message) as any;
  if (!j || j.t !== "verdict") return null;
  return { ...j, seq: m.sequence_number, consensus: m.consensus_timestamp } as Verdict;
}

/** The bond's live balance (fee-asset units), from the Mirror Node. */
export async function fetchBondBalance(init?: RequestInit): Promise<number | null> {
  try {
    const r = await fetch(`${CONFIG.mirror}/api/v1/accounts/${CONFIG.bondId}/tokens?token.id=0.0.429274`, init);
    if (!r.ok) return null;
    const j = (await r.json()) as { tokens: { balance: number }[] };
    return j.tokens[0]?.balance ?? 0;
  } catch {
    return null;
  }
}
