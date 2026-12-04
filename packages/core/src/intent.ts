import { hashStruct, hashTypedData, type Address, type Hex } from "viem";
import { z } from "zod";

export const KIND = { SWAP_EXACT_IN: 0, TRANSFER: 1 } as const;

const addr = z.string().regex(/^0x[0-9a-fA-F]{40}$/, "EVM address").transform((s) => s.toLowerCase() as Address);
const big = z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative(), z.bigint()]).transform((v) => BigInt(v));

/** Wire format (JSON): bigints as decimal strings. */
export const IntentSchema = z.object({
  chain: z.enum(["hedera:testnet", "tachi:signet"]).default("hedera:testnet"),
  vault: addr.default("0x0000000000000000000000000000000000000000"),
  kind: z.enum(["SWAP_EXACT_IN", "TRANSFER"]),
  tokenIn: addr,
  tokenOut: addr.default("0x0000000000000000000000000000000000000000"),
  amountIn: big,
  minAmountOut: big.default(0n),
  target: addr,
  poolFee: z.number().int().min(0).max(1_000_000).default(3000),
  deadline: z.number().int().positive(),
  nonce: big.default(0n),
  memo: z.string().max(280).optional(),
});
export type Intent = z.output<typeof IntentSchema>;
export type IntentInput = z.input<typeof IntentSchema>;

export const intentTypes = {
  Intent: [
    { name: "kind", type: "uint8" },
    { name: "tokenIn", type: "address" },
    { name: "tokenOut", type: "address" },
    { name: "amountIn", type: "uint256" },
    { name: "minAmountOut", type: "uint256" },
    { name: "target", type: "address" },
    { name: "poolFee", type: "uint24" },
    { name: "deadline", type: "uint64" },
    { name: "nonce", type: "uint256" },
  ],
} as const;

export const verdictTypes = {
  Verdict: [
    { name: "intentHash", type: "bytes32" },
    { name: "granted", type: "bool" },
    { name: "reason", type: "uint8" },
    { name: "issuedAt", type: "uint64" },
    { name: "hcsSeq", type: "uint64" },
    { name: "hcsTopic", type: "uint64" },
  ],
} as const;

/** The struct the vault takes (ABI tuple order). */
export function toSolidityIntent(it: Intent) {
  return {
    kind: KIND[it.kind],
    tokenIn: it.tokenIn,
    tokenOut: it.tokenOut,
    amountIn: it.amountIn,
    minAmountOut: it.minAmountOut,
    target: it.target,
    poolFee: it.poolFee,
    deadline: BigInt(it.deadline),
    nonce: it.nonce,
  };
}

/** EIP-712 hashStruct(Intent): equals NaysayerVault.intentHash(it). The memo is NOT hashed. */
export function intentHash(it: Intent): Hex {
  return hashStruct({ primaryType: "Intent", types: intentTypes, data: toSolidityIntent(it) });
}

export const CHAIN_IDS = { "hedera:testnet": 296, "tachi:signet": 0x54434849 } as const;

export type Verdict = {
  intentHash: Hex;
  granted: boolean;
  reason: number;
  issuedAt: bigint;
  hcsSeq: bigint;
  hcsTopic: bigint;
};

export function verdictDomain(chain: keyof typeof CHAIN_IDS, vault: Address) {
  return { name: "Naysayer", version: "1", chainId: CHAIN_IDS[chain], verifyingContract: vault } as const;
}

export function verdictDigest(chain: keyof typeof CHAIN_IDS, vault: Address, v: Verdict): Hex {
  return hashTypedData({ domain: verdictDomain(chain, vault), types: verdictTypes, primaryType: "Verdict", message: v });
}

/** "0.0.12345" -> 0x0000…3039 (HTS/contract long-zero address). */
export function idToAddress(id: string): Address {
  const m = /^0\.0\.(\d+)$/.exec(id.trim());
  if (!m) throw new Error(`not a Hedera entity id: ${id}`);
  return `0x${BigInt(m[1]!).toString(16).padStart(40, "0")}` as Address;
}

/** Long-zero address -> "0.0.N" (null if it is not a long-zero address). */
export function addressToId(a: string): string | null {
  const h = a.toLowerCase().replace(/^0x/, "");
  if (!/^0{24}[0-9a-f]{16}$/.test(h)) return null;
  return `0.0.${BigInt("0x" + h).toString()}`;
}
