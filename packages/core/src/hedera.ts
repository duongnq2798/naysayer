import type { Address } from "viem";

/** Verified testnet facts (docs/SPEC.md, research TESTNET_FACTS). Tokens are pinned by ID, never by name. */
export const HEDERA_TESTNET = {
  chainId: 296,
  rpc: "https://testnet.hashio.io/api",
  mirror: "https://testnet.mirrornode.hedera.com",
  hashscan: "https://hashscan.io/testnet",
  tokens: {
    /** SaucerSwap testnet pool USDC ("USD Coin", 6 dp). */
    USDC_SS: { id: "0.0.5449", address: "0x0000000000000000000000000000000000001549" as Address, decimals: 6 },
    /** Wrapped HBAR HTS token (8 dp). */
    WHBAR: { id: "0.0.15058", address: "0x0000000000000000000000000000000000003ad2" as Address, decimals: 8 },
    /** Circle USDC, the x402 payment asset (6 dp). */
    USDC_CIRCLE: { id: "0.0.429274", address: "0x0000000000000000000000000000000000068cda" as Address, decimals: 6 },
  },
  /** Fake tokens with symbol "USDC" whose names are prompt injections (live on SaucerSwap testnet). */
  knownHostileTokens: ["0.0.11692495", "0.0.11692678"],
  whbarContract: { id: "0.0.15057", address: "0x0000000000000000000000000000000000003ad1" as Address },
  saucerswap: {
    router: { id: "0.0.1414040", address: "0x0000000000000000000000000000000000159398" as Address },
    quoterV2: { id: "0.0.1390002", address: "0x00000000000000000000000000000000001535b2" as Address },
    poolUsdcWhbar: { id: "0.0.9283328", fee: 3000 },
  },
  chainlink: {
    HBAR_USD: "0x59bC155EB6c6C415fE43255aF66EcF0523c92B4a" as Address,
  },
  x402: {
    network: "hedera:testnet",
    facilitator: "https://x402.org/facilitator",
    asset: "0.0.429274",
    priceAtomic: "10000", // $0.01
  },
} as const;
