/**
 * ENSv2 on Sepolia: the agent fleet under naysayer.eth.
 *   tsx 18-ens-fleet.ts deploy   deploy AgentFleetResolver, copy naysayer.eth's records into it, write the fleet's
 *                                records, check the resolver directly, then point naysayer.eth at it and verify
 *                                through the Universal Resolver (rolls back to the old resolver if the parent breaks)
 *   tsx 18-ens-fleet.ts delegate let the treasury agent's own key edit treasury.naysayer.eth, and have it write one record
 *   tsx 18-ens-fleet.ts resolve  read everything back through the Universal Resolver
 * Subnames have no registry entry: the Universal Resolver finds naysayer.eth's resolver and calls ENSIP-10 resolve().
 */
import { createPublicClient, createWalletClient, encodeFunctionData, decodeFunctionResult, http, parseAbi, parseEther, toHex, type Hex } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { sepolia } from "viem/chains";
import { namehash, normalize, packetToBytes } from "viem/ens";
import { readFileSync } from "node:fs";
import { resolve as resolve_ } from "node:path";
import { NAYSAYER_DEPLOYMENT } from "@naysayer/core";
import { ROOT, need, readDeployments, writeDeployments } from "./lib/env.js";

const PARENT = "naysayer.eth";
const RPC = process.env.SEPOLIA_RPC ?? "https://ethereum-sepolia-rpc.publicnode.com";
const UNIVERSAL = "0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe";
const ETH_REGISTRY = "0xd4ebcbbdf463c9c45784603db0ddd499bc44a8b4";
const REPO = "https://github.com/duongnq2798/naysayer";

const key = (n: string) => { const k = need(n); return (k.startsWith("0x") ? k : `0x${k}`) as Hex; };
const owner = privateKeyToAccount(key("SEPOLIA_PRIVATE_KEY"));
const pub = createPublicClient({ chain: sepolia, transport: http(RPC) });
const wallet = createWalletClient({ account: owner, chain: sepolia, transport: http(RPC) });

const resolverAbi = parseAbi([
  "function setTexts(bytes32 node, string[] keys, string[] values)",
  "function setText(bytes32 node, string key, string value)",
  "function setOperator(bytes32 node, address operator)",
  "function operatorOf(bytes32 node) view returns (address)",
  "function text(bytes32 node, string key) view returns (string)",
  "function resolve(bytes name, bytes data) view returns (bytes)",
]);
const registryAbi = parseAbi(["function findTokenId(string label) view returns (uint256)", "function getResolver(string label) view returns (address)", "function setResolver(uint256 anyId, address resolver)"]);

/** Every key naysayer.eth already carries; values are copied from the current resolver, not retyped. */
const PARENT_KEYS = [
  "agent-endpoint[web]", "agent-context", "description", "url", "com.github",
  "naysayer.verdict-signer", "naysayer.hcs-verdicts", "naysayer.pay-to", "naysayer.agent-id",
  "agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][265]",
];

const d0 = readDeployments() as any;
const accounts = { treasury: need("TREASURY_AGENT_ACCOUNT_ID"), customer: need("CUSTOMER_AGENT_ACCOUNT_ID") };
/** The fleet: agents that live under naysayer.eth. Values come from the live deployment. */
const FLEET: Record<string, Record<string, string>> = {
  [`treasury.${PARENT}`]: {
    description: "Treasury agent: keeps a two-asset vault near its target weights and asks naysayer.eth before every trade.",
    "agent-context": `Autonomous treasury agent on hedera:testnet. Claude proposes direction and size; code fixes token addresses, minimum output, nonce and deadline. Every trade needs a ruling from ${PARENT}; the vault refuses without one.`,
    "naysayer.role": "treasury-agent",
    "naysayer.account": `hedera:testnet:${accounts.treasury}`,
    "naysayer.vault": `hedera:testnet:${NAYSAYER_DEPLOYMENT.vault.id}`,
    "naysayer.guard": PARENT,
    "com.github": `${REPO}/blob/main/apps/agent/src/run.ts`,
  },
  [`customer.${PARENT}`]: {
    description: "Customer agent: an MCP client that pays naysayer.eth for a ruling before it acts.",
    "agent-context": `Test customer on hedera:testnet. Calls the naysayer_check_action MCP tool (npx naysayer-mcp) and pays $0.01 per ruling over x402. Its payments are the builder's own and are not revenue.`,
    "naysayer.role": "customer-agent",
    "naysayer.account": `hedera:testnet:${accounts.customer}`,
    "naysayer.guard": PARENT,
    "com.github": `${REPO}/tree/main/packages/mcp`,
  },
};

async function send(label: string, req: any, w = wallet) {
  const hash = await w.writeContract(req);
  const rc = await pub.waitForTransactionReceipt({ hash });
  console.log(`${label}: ${rc.status} https://sepolia.etherscan.io/tx/${hash}`);
  if (rc.status !== "success") throw new Error(`${label} failed`);
  return hash;
}
const viaUniversal = (name: string, k: string) => pub.getEnsText({ name: normalize(name), key: k, universalResolverAddress: UNIVERSAL });
/** Reads can lag a write by a block on a load-balanced RPC, so a mismatch is retried a few times before it counts. */
async function expect(read: () => Promise<string | null>, want: string, what: string) {
  let got: string | null = null;
  for (let i = 0; i < 6; i++) {
    got = await read().catch((e) => `ERROR ${(e as Error).message.slice(0, 120)}`);
    if (got === want) return;
    await new Promise((r) => setTimeout(r, 4000));
  }
  throw new Error(`${what}: got ${JSON.stringify(got)}`);
}
async function viaResolve(resolver: Hex, name: string, k: string) {
  const call = encodeFunctionData({ abi: resolverAbi, functionName: "text", args: [namehash(normalize(name)), k] });
  const out = await pub.readContract({ address: resolver, abi: resolverAbi, functionName: "resolve", args: [toHex(packetToBytes(normalize(name))), call] });
  return decodeFunctionResult({ abi: resolverAbi, functionName: "text", data: out });
}

async function deploy() {
  const old = d0.ens.agentResolver as Hex;
  let fleet = d0.ens.fleetResolver as Hex | undefined;
  if (!fleet) {
    const art = JSON.parse(readFileSync(resolve_(ROOT, "contracts/out/AgentFleetResolver.sol/AgentFleetResolver.json"), "utf8"));
    const hash = await wallet.deployContract({ abi: art.abi, bytecode: art.bytecode.object, args: [owner.address] });
    const rc = await pub.waitForTransactionReceipt({ hash });
    fleet = rc.contractAddress!;
    console.log(`AgentFleetResolver deployed ${fleet} https://sepolia.etherscan.io/tx/${hash}`);
    writeDeployments({ ens: { ...d0.ens, fleetResolver: fleet, fleetDeployTx: hash } } as any);
  }
  // 1. copy the parent's records from the resolver that serves them today
  const parentNode = namehash(normalize(PARENT));
  const values = await Promise.all(PARENT_KEYS.map((k) => pub.readContract({ address: old, abi: resolverAbi, functionName: "text", args: [parentNode, k] })));
  const copied = PARENT_KEYS.map((k, i) => [k, values[i]] as const).filter(([, v]) => v !== "");
  copied.push(["naysayer.fleet", Object.keys(FLEET).join(",")]);
  console.log(`copying ${copied.length} records for ${PARENT}`);
  const same = async (node: Hex, rec: readonly (readonly [string, string])[]) => (await Promise.all(rec.map(([k]) => pub.readContract({ address: fleet!, abi: resolverAbi, functionName: "text", args: [node, k] })))).every((v, i) => v === rec[i]![1]);
  if (!(await same(parentNode, copied))) await send("parent records", { address: fleet, abi: resolverAbi, functionName: "setTexts", args: [parentNode, copied.map(([k]) => k), copied.map(([, v]) => v)] });
  // 2. the fleet
  for (const [name, rec] of Object.entries(FLEET)) {
    if (!(await same(namehash(normalize(name)), Object.entries(rec)))) await send(`${name} records`, { address: fleet, abi: resolverAbi, functionName: "setTexts", args: [namehash(normalize(name)), Object.keys(rec), Object.values(rec)] });
  }
  // 3. check the new resolver directly (ENSIP-10 path) before the name points at it
  for (const [k, v] of copied) await expect(() => viaResolve(fleet!, PARENT, k), v, `new resolver, ${PARENT} ${k}`);
  for (const [name, rec] of Object.entries(FLEET)) for (const [k, v] of Object.entries(rec)) await expect(() => viaResolve(fleet!, name, k), v, `new resolver, ${name} ${k}`);
  console.log("new resolver answers correctly for the parent and the fleet");
  // 4. switch, verify through the Universal Resolver, roll back if the parent name breaks
  const tokenId = await pub.readContract({ address: ETH_REGISTRY, abi: registryAbi, functionName: "findTokenId", args: ["naysayer"] });
  await send("point naysayer.eth at the fleet resolver", { address: ETH_REGISTRY, abi: registryAbi, functionName: "setResolver", args: [tokenId, fleet] });
  try {
    for (const [k, v] of copied) await expect(() => viaUniversal(PARENT, k), v, `Universal Resolver, ${PARENT} ${k}`);
    console.log(`${PARENT}: all ${copied.length} records resolve through the Universal Resolver`);
  } catch (e) {
    console.log(`parent check failed (${(e as Error).message.slice(0, 160)}); rolling back`);
    await send("roll back to the previous resolver", { address: ETH_REGISTRY, abi: registryAbi, functionName: "setResolver", args: [tokenId, old] });
    throw e;
  }
  writeDeployments({ ens: { ...(readDeployments() as any).ens, fleet: Object.keys(FLEET), previousResolver: old } } as any);
  await resolve();
}

/** The treasury agent's own key gets the right to edit its own name, and uses it once. */
async function delegate() {
  const fleet = (readDeployments() as any).ens.fleetResolver as Hex;
  const agent = privateKeyToAccount(key("TREASURY_AGENT_PRIVATE_KEY"));
  const name = `treasury.${PARENT}`;
  const node = namehash(normalize(name));
  if ((await pub.readContract({ address: fleet, abi: resolverAbi, functionName: "operatorOf", args: [node] })).toLowerCase() !== agent.address.toLowerCase()) {
    await send(`delegate ${name} to ${agent.address}`, { address: fleet, abi: resolverAbi, functionName: "setOperator", args: [node, agent.address] });
  }
  if ((await pub.getBalance({ address: agent.address })) < parseEther("0.002")) {
    const hash = await wallet.sendTransaction({ to: agent.address, value: parseEther("0.004") });
    await pub.waitForTransactionReceipt({ hash });
    console.log(`gas for the agent's key: https://sepolia.etherscan.io/tx/${hash}`);
  }
  const agentWallet = createWalletClient({ account: agent, chain: sepolia, transport: http(RPC) });
  const tx = await send("agent writes its own record", { address: fleet, abi: resolverAbi, functionName: "setText", args: [node, "naysayer.operator", agent.address] }, agentWallet as any);
  // and it cannot touch the parent
  const denied = await pub.simulateContract({ account: agent, address: fleet, abi: resolverAbi, functionName: "setText", args: [namehash(normalize(PARENT)), "naysayer.verdict-signer", agent.address] }).then(() => false, () => true);
  console.log(`agent editing ${PARENT}: ${denied ? "refused (as it should be)" : "ALLOWED (bug)"}`);
  writeDeployments({ ens: { ...(readDeployments() as any).ens, delegateTx: tx, treasuryOperator: agent.address } } as any);
}

async function resolve() {
  for (const name of [PARENT, ...Object.keys(FLEET)]) {
    const keys = name === PARENT ? ["agent-endpoint[web]", "naysayer.verdict-signer", "naysayer.fleet"] : [...Object.keys(FLEET[name]!), "naysayer.operator"];
    for (const k of keys) console.log(`${name} ${k} = ${await viaUniversal(name, k).catch((e) => `ERROR ${(e as Error).message.slice(0, 140)}`)}`);
  }
}

const cmd = process.argv[2] ?? "resolve";
await (cmd === "deploy" ? deploy() : cmd === "delegate" ? delegate() : resolve());
