#!/usr/bin/env node
/**
 * naysayer check --in 0.0.15058 --out 0.0.5449 --amount 100000000 --min 48000 [--memo "..."] [--api URL | --ens name]
 * Env: NAYSAYER_API (or --api), HEDERA_ACCOUNT_ID, HEDERA_PRIVATE_KEY (ECDSA hex or DER). Costs $0.01 testnet USDC.
 */
import { Naysayer, NaysayerError, HEDERA_TESTNET, idToAddress } from "./index.js";

const argv = process.argv.slice(2);
const arg = (k: string) => {
  const i = argv.indexOf(`--${k}`);
  return i >= 0 ? argv[i + 1] : undefined;
};
const addr = (v: string) => (v.startsWith("0x") ? v : idToAddress(v));

async function main() {
  if (argv[0] !== "check" || !arg("in") || !arg("amount")) {
    console.log("usage: naysayer check --in <token id|0x> --out <token id|0x> --amount <units> [--min <units>] [--target <id|0x>] [--memo text] [--api url | --ens name]");
    process.exit(argv[0] === "check" ? 1 : 0);
  }
  const accountId = process.env.HEDERA_ACCOUNT_ID;
  const privateKey = process.env.HEDERA_PRIVATE_KEY;
  if (!accountId || !privateKey) throw new Error("set HEDERA_ACCOUNT_ID and HEDERA_PRIVATE_KEY (a testnet account associated with USDC 0.0.429274)");
  const payer = { accountId, privateKey };
  const ens = arg("ens");
  const api = arg("api") ?? process.env.NAYSAYER_API;
  if (!ens && !api) throw new Error("pass --api <url> or --ens <name> (or set NAYSAYER_API)");
  const ns = ens ? await Naysayer.fromEns(ens, { payer }) : await Naysayer.connect(api!, { payer });
  console.error(`resolved ${ns.resolvedFrom} · price ${ns.card.price.usd} USD · signer ${ns.card.verdictSigner}`);
  const v = await ns.check({
    kind: arg("out") ? "SWAP_EXACT_IN" : "TRANSFER",
    tokenIn: addr(arg("in")!),
    tokenOut: arg("out") ? addr(arg("out")!) : undefined,
    amountIn: arg("amount")!,
    minAmountOut: arg("min") ?? "0",
    target: addr(arg("target") ?? HEDERA_TESTNET.saucerswap.router.id),
    memo: arg("memo"),
  });
  console.log(`${v.granted ? "GRANTED" : "DENIED"} ${v.reasonName}`);
  console.log(v.explanation);
  for (const c of v.checks) console.log(`  ${c.ok ? "pass" : "FAIL"} ${c.name}: ${c.detail}`);
  console.log(`critic: ${v.critic.status} ${v.critic.decision ?? ""} ${v.critic.rationale ?? ""}`);
  console.log(`HCS: ${v.hcs.url}`);
  console.log(`payment: ${v.payment?.transaction ?? "(none)"} · signature valid: ${v.signatureValid}`);
  process.exit(v.granted ? 0 : 2);
}

main().catch((e) => {
  console.error(e instanceof NaysayerError ? `${e.message} ${JSON.stringify(e.body ?? "")}` : e);
  process.exit(1);
});
