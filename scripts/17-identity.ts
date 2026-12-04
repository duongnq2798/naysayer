/**
 * On-chain agent identity.
 *   tsx 17-identity.ts register   register Naysayer in the ERC-8004 IdentityRegistry on Hedera testnet
 *                                 (0x8004A818BFB912233c491871b3d84c89A494BD9e, listed in erc-8004/erc-8004-contracts)
 *   tsx 17-identity.ts ens        publish the ENSIP-25 link on naysayer.eth: agent-registration[<registry>][<agentId>] = "1"
 *   tsx 17-identity.ts show       read both back
 */
import { createPublicClient, createWalletClient, decodeEventLog, http, parseAbi, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { namehash, normalize } from "viem/ens";
import { HEDERA_TESTNET } from "@naysayer/core";
import { need, publicClient, readDeployments, walletClient, writeDeployments } from "./lib/env.js";

const REGISTRY = "0x8004A818BFB912233c491871b3d84c89A494BD9e" as const;
const AGENT_URI = `${process.env.PUBLIC_API_URL ?? "https://naysayer-api.vercel.app"}/.well-known/agent-registration.json`;
const registryAbi = parseAbi([
  "function register(string agentURI) returns (uint256)",
  "function tokenURI(uint256 tokenId) view returns (string)",
  "function ownerOf(uint256 tokenId) view returns (address)",
  "event Registered(uint256 indexed agentId, string agentURI, address indexed owner)",
]);
/** ERC-7930 interoperable address of the registry on chain 296: version 0001, type 0000 (eip155), chain ref 0x0128, 20-byte address. */
const REGISTRY_7930 = `0x0001000002012814${REGISTRY.slice(2).toLowerCase()}`;
const ENS_NAME = "naysayer.eth";
const UNIVERSAL = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe";

const cmd = process.argv[2] ?? "show";
const d = readDeployments() as any;

if (cmd === "register") {
  if (d.identity?.agentId) {
    console.log("already registered:", d.identity);
  } else {
    const owner = walletClient("NAYSAYER");
    const hash = await owner.writeContract({ address: REGISTRY, abi: registryAbi, functionName: "register", args: [AGENT_URI], gas: 600_000n });
    const rc = await publicClient.waitForTransactionReceipt({ hash });
    let agentId: string | null = null;
    for (const log of rc.logs) {
      try {
        const ev = decodeEventLog({ abi: registryAbi, data: log.data, topics: log.topics });
        if (ev.eventName === "Registered") agentId = (ev.args as any).agentId.toString();
      } catch {}
    }
    console.log(`register: ${rc.status} agentId ${agentId} gas ${rc.gasUsed} ${HEDERA_TESTNET.hashscan}/transaction/${hash}`);
    if (rc.status !== "success" || !agentId) throw new Error("registration failed");
    writeDeployments({ identity: { standard: "ERC-8004", chain: "eip155:296", registry: REGISTRY, registry7930: REGISTRY_7930, agentId, agentURI: AGENT_URI, owner: owner.account.address, registerTx: hash } } as any);
  }
} else if (cmd === "ens") {
  if (!d.identity?.agentId) throw new Error("register first");
  const k = need("SEPOLIA_PRIVATE_KEY");
  const account = privateKeyToAccount((k.startsWith("0x") ? k : `0x${k}`) as Hex);
  const rpc = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
  const pub = createPublicClient({ chain: sepolia, transport: http(rpc) });
  const wallet = createWalletClient({ account, chain: sepolia, transport: http(rpc) });
  const key = `agent-registration[${REGISTRY_7930}][${d.identity.agentId}]`;
  const hash = await wallet.writeContract({
    address: d.ens.agentResolver,
    abi: parseAbi(["function setTexts(bytes32 node, string[] keys, string[] values)"]),
    functionName: "setTexts",
    args: [namehash(normalize(ENS_NAME)), [key, "naysayer.agent-id"], ["1", `eip155:296:${REGISTRY}:${d.identity.agentId}`]],
  });
  const rc = await pub.waitForTransactionReceipt({ hash });
  console.log(`ENS ${key} = "1": ${rc.status} https://sepolia.etherscan.io/tx/${hash}`);
  writeDeployments({ identity: { ...d.identity, ensKey: key, ensTx: hash } } as any);
} else {
  if (!d.identity?.agentId) throw new Error("not registered");
  const id = BigInt(d.identity.agentId);
  console.log("tokenURI:", await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "tokenURI", args: [id] }));
  console.log("ownerOf:", await publicClient.readContract({ address: REGISTRY, abi: registryAbi, functionName: "ownerOf", args: [id] }));
  if (d.identity.ensKey) {
    const pub = createPublicClient({ chain: sepolia, transport: http(process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com") });
    console.log(`ENS ${d.identity.ensKey} =`, await pub.getEnsText({ name: normalize(ENS_NAME), key: d.identity.ensKey, universalResolverAddress: UNIVERSAL }));
  }
}
process.exit(0);
