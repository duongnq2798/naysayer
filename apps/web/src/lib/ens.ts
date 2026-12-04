import { createPublicClient, http } from "viem";
import { sepolia } from "viem/chains";
import { normalize } from "viem/ens";

export const ENS_NAME = "naysayer.eth";
const UNIVERSAL = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe";
export const ENS_KEYS = [
  "agent-endpoint[web]",
  "agent-context",
  "agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][265]",
  "naysayer.agent-id",
  "naysayer.verdict-signer",
  "naysayer.hcs-verdicts",
  "naysayer.pay-to",
  "url",
] as const;

/** Resolves the agent's records live from ENSv2 on Sepolia (server side). Returns null values on failure, never placeholders. */
export async function resolveAgentRecords(): Promise<{ key: string; value: string | null }[]> {
  const client = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com") });
  return Promise.all(
    ENS_KEYS.map(async (key) => ({
      key,
      value: await client.getEnsText({ name: normalize(ENS_NAME), key, universalResolverAddress: UNIVERSAL }).catch(() => null),
    })),
  );
}
