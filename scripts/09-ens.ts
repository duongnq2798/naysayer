/**
 * ENSv2 on Sepolia: register naysayer.eth and publish the agent's records, then resolve them back.
 *   tsx 09-ens.ts register   mint MockUSDC -> approve -> commit -> wait -> register (1 year)
 *   tsx 09-ens.ts records    set text records on PublicResolverV2 (ENSIP-26 agent-endpoint[web], agent-context, …)
 *   tsx 09-ens.ts resolve    read the records back through the Universal Resolver (what the SDK does)
 * Contracts verified on Sourcify (chain 11155111). Sepolia key: SEPOLIA_PRIVATE_KEY in .env.
 */
import { createPublicClient, createWalletClient, http, parseAbi, zeroAddress, zeroHash, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { namehash, normalize } from "viem/ens";
import { randomBytes } from "node:crypto";
import { NAYSAYER_DEPLOYMENT } from "@naysayer/core";
import { readFileSync } from "node:fs";
import { resolve as resolve_ } from "node:path";
import { ROOT, need, readDeployments, writeDeployments, sleep } from "./lib/env.js";

const LABEL = process.env.ENS_LABEL ?? "naysayer";
const NAME = `${LABEL}.eth`;
const API = process.env.PUBLIC_API_URL ?? "https://naysayer-api.vercel.app";
const RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const REGISTRAR = "0xf633e7fc17e2bbe0d0965d18ec1821dcb754a3d3";
const RESOLVER = "0xdc4a563d00f5c3012b699794eb9e13a561be386f";
const UNIVERSAL = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe";
const MOCK_USDC = "0x240b0316df57887dbbe58b586508b19e633a14aa";
const YEAR = 31_536_000n;

const registrarAbi = parseAbi([
  "function isAvailable(string label) view returns (bool)",
  "function MIN_COMMITMENT_AGE() view returns (uint64)",
  "function getRegisterPrice(string label, uint64 duration, address paymentToken) view returns (uint256 base, uint256 premium)",
  "function makeCommitment(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, bytes32 referrer) pure returns (bytes32)",
  "function commit(bytes32 commitment)",
  "function register(string label, address owner, bytes32 secret, address subregistry, address resolver, uint64 duration, address paymentToken, bytes32 referrer) returns (uint256 tokenId)",
]);
const erc20Abi = parseAbi(["function mint(address to, uint256 amount)", "function approve(address spender, uint256 amount) returns (bool)", "function balanceOf(address) view returns (uint256)"]);
const resolverAbi = parseAbi(["function setTexts(bytes32 node, string[] keys, string[] values)", "function text(bytes32 node, string key) view returns (string)"]);
const registryAbi = parseAbi(["function findTokenId(string label) view returns (uint256)", "function getResolver(string label) view returns (address)", "function setResolver(uint256 anyId, address resolver)"]);
const ETH_REGISTRY = "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4";

const k = need("SEPOLIA_PRIVATE_KEY");
const account = privateKeyToAccount((k.startsWith("0x") ? k : `0x${k}`) as Hex);
const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
const wallet = createWalletClient({ account, chain: sepolia, transport: http(RPC) });

async function send(label: string, req: Parameters<typeof wallet.writeContract>[0]) {
  const hash = await wallet.writeContract(req);
  const rc = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label}: ${rc.status} https://sepolia.etherscan.io/tx/${hash}`);
  if (rc.status !== "success") throw new Error(`${label} failed`);
  return hash;
}

/** The records an agent needs to find, verify and pay Naysayer. Values come from the live deployment, not literals here. */
const records: Record<string, string> = {
  "agent-endpoint[web]": API, // ENSIP-26: where the agent is served (x402-paid POST /v1/verdict; card at /.well-known/agent.json)
  "agent-context": `NAYSAYER: paid pre-trade rulings for autonomous agents. POST ${API}/v1/verdict, $0.01 USDC (0.0.429274) over x402 on hedera:testnet. Rulings anchored on HCS topic ${NAYSAYER_DEPLOYMENT.topics.verdicts}.`,
  description: "The agent that gets paid to say no.",
  url: "https://naysayer.vercel.app",
  "com.github": "duongnq2798/naysayer",
  "naysayer.verdict-signer": NAYSAYER_DEPLOYMENT.verdictSigner, // EIP-712 key callers check rulings against
  "naysayer.hcs-verdicts": NAYSAYER_DEPLOYMENT.topics.verdicts,
  "naysayer.pay-to": `hedera:testnet:${NAYSAYER_DEPLOYMENT.payTo}`,
};

async function register() {
  if (!(await pub.readContract({ address: REGISTRAR, abi: registrarAbi, functionName: "isAvailable", args: [LABEL] }))) {
    return console.log(`${NAME} is not available (already registered?)`);
  }
  const [base, premium] = await pub.readContract({ address: REGISTRAR, abi: registrarAbi, functionName: "getRegisterPrice", args: [LABEL, YEAR, MOCK_USDC] });
  const price = base + premium;
  console.log(`${NAME}: 1 year costs ${Number(price) / 1e6} MockUSDC (test token)`);
  const bal = await pub.readContract({ address: MOCK_USDC, abi: erc20Abi, functionName: "balanceOf", args: [account.address] });
  if (bal < price) await send("mint MockUSDC", { address: MOCK_USDC, abi: erc20Abi, functionName: "mint", args: [account.address, price * 2n] });
  await send("approve registrar", { address: MOCK_USDC, abi: erc20Abi, functionName: "approve", args: [REGISTRAR, price * 2n] });

  const secret = `0x${randomBytes(32).toString("hex")}` as Hex;
  const args = [LABEL, account.address, secret, zeroAddress, RESOLVER, YEAR, zeroHash] as const;
  const commitment = await pub.readContract({ address: REGISTRAR, abi: registrarAbi, functionName: "makeCommitment", args });
  await send("commit", { address: REGISTRAR, abi: registrarAbi, functionName: "commit", args: [commitment] });
  const wait = Number(await pub.readContract({ address: REGISTRAR, abi: registrarAbi, functionName: "MIN_COMMITMENT_AGE" }));
  console.log(`waiting ${wait + 15}s for the commitment to mature…`);
  await sleep((wait + 15) * 1000);
  const tx = await send("register", {
    address: REGISTRAR,
    abi: registrarAbi,
    functionName: "register",
    args: [LABEL, account.address, secret, zeroAddress, RESOLVER, YEAR, MOCK_USDC, zeroHash],
  });
  writeDeployments({ ens: { name: NAME, owner: account.address, registerTx: tx, chain: "sepolia", resolver: RESOLVER } });
}

/**
 * PublicResolverV2 only authorises names known to the legacy NameWrapper, so a fresh v2 name cannot write to it.
 * We deploy our own AgentRecordsResolver (contracts/src/ens), point the name at it, and write the records there.
 */
async function setRecords() {
  const d = readDeployments() as any;
  let resolver = d.ens?.agentResolver as Hex | undefined;
  if (!resolver) {
    const art = JSON.parse(readFileSync(resolve_(ROOT, "contracts/out/AgentRecordsResolver.sol/AgentRecordsResolver.json"), "utf8"));
    const hash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args: [account.address] });
    const rc = await pub.waitForTransactionReceipt({ hash });
    resolver = rc.contractAddress!;
    console.log(`AgentRecordsResolver deployed ${resolver} https://sepolia.etherscan.io/tx/${hash}`);
    writeDeployments({ ens: { ...(d.ens ?? { name: NAME }), agentResolver: resolver, resolverDeployTx: hash } });
  }
  const current = await pub.readContract({ address: ETH_REGISTRY, abi: registryAbi, functionName: "getResolver", args: [LABEL] });
  if (current.toLowerCase() !== resolver.toLowerCase()) {
    const tokenId = await pub.readContract({ address: ETH_REGISTRY, abi: registryAbi, functionName: "findTokenId", args: [LABEL] });
    await send("point name at resolver", { address: ETH_REGISTRY, abi: registryAbi, functionName: "setResolver", args: [tokenId, resolver] });
  }
  const node = namehash(normalize(NAME));
  const tx = await send(`set ${Object.keys(records).length} records`, { address: resolver, abi: resolverAbi, functionName: "setTexts", args: [node, Object.keys(records), Object.values(records)] });
  const d2 = readDeployments() as any;
  writeDeployments({ ens: { ...d2.ens, recordsTx: tx, records: Object.keys(records) } });
}

async function resolve() {
  for (const key of Object.keys(records)) {
    const v = await pub.getEnsText({ name: normalize(NAME), key, universalResolverAddress: UNIVERSAL }).catch((e) => `ERROR ${(e as Error).message.slice(0, 120)}`);
    console.log(`${NAME} ${key} = ${v}`);
  }
}

const cmd = process.argv[2] ?? "resolve";
await (cmd === "register" ? register() : cmd === "records" ? setRecords() : resolve());
