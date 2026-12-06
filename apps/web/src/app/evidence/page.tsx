import { PageHead, Ext } from "@/ui/page-head";
import { CONFIG } from "@/lib/hcs";

export const metadata = { title: "Evidence · NAYSAYER", description: "Every claim with a link to the transaction or ledger message that proves it, and where the guarantee stops." };
const H = CONFIG.hashscan;
const ruling = (n: number) => `${H}/topic/${CONFIG.verdictsTopic}/message/${n}`;

const deployed = [
  ["NaysayerVault", `${CONFIG.vaultId} · ${CONFIG.vaultAddress}`, `${H}/contract/${CONFIG.vaultId}`],
  ["NaysayerBond", `${CONFIG.bondId} · ${CONFIG.bondAddress}`, `${H}/contract/${CONFIG.bondId}`],
  ["First vault (v1, no bond hook)", CONFIG.vaultV1Id, `${H}/contract/${CONFIG.vaultV1Id}`],
  ["HCS topic: verdicts", CONFIG.verdictsTopic, `${H}/topic/${CONFIG.verdictsTopic}`],
  ["HCS topic: books", CONFIG.booksTopic, `${H}/topic/${CONFIG.booksTopic}`],
  ["Naysayer account (receives fees)", CONFIG.naysayerAccount, `${H}/account/${CONFIG.naysayerAccount}`],
  ["Treasury agent (vault executor)", "0.0.11699113", `${H}/account/0.0.11699113`],
  ["Verdict signer (EIP-712)", CONFIG.signer, ""],
  ["NaysayerGate on Bitcoin (Tachi Signet)", "0xecdb36f2fd40e3d76a2409809326c2fc86c32de1", "https://signet.tachibtcscan.com/tx/927f3cf7b9e210aaa7c471840e0e8f970c924817b7e02e724f7b9cae128239f6"],
  ["ERC-8004 identity (Hedera testnet)", "agentId 265 in IdentityRegistry 0x8004A818BFB912233c491871b3d84c89A494BD9e", `${H}/transaction/0xf332a1008eb51dca6d9aff633e6e18dd0f9ec0e3a06616f939ef354b763acfef`],
  ["ENSIP-25 link: name to registry", "agent-registration[…chain 296 registry…][265] = 1 on naysayer.eth", "https://sepolia.etherscan.io/tx/0x5ae3adad8257f2919a98137e25bf93d3590bc0f4591669a91b6c81eeec0d1f6a"],
  ["ENS name (ENSv2, Sepolia)", "naysayer.eth · registered", "https://sepolia.etherscan.io/tx/0xff0a587fb16a63886fcfce5f93d7fbfecc3df2159e0e3f5a8130b6df3559a062"],
  ["ENS agent records resolver", "0xd1d4b7d03ee56d799d16c069c0cdb0a54623ca90 · 8 records", "https://sepolia.etherscan.io/tx/0xd5f1cc1161509845a84de160ae7ca3377632cc32b29e22645c3620a4d7d8f007"],
] as const;

const moments = [
  ["Vault refuses without reverting", "An agent tried to swap into a fake “USDC”. The vault emitted Decision(false, TOKEN_NOT_ALLOWLISTED) in a successful transaction.", `${H}/transaction/0xd0b51bf1092db0d4111dfed8e9baf3e45b77fdbcba318ae190ea6d6aa327b394`, ruling(2)],
  ["Granted swap, verdict checked on chain", "2 WHBAR → 4.585080 USDC through SaucerSwap V2. The vault recovered Naysayer’s signature before swapping.", `${H}/transaction/0x21f8bd8432a8d2d1ab621426be900e9021fcb851965f9a402413541a12c65443`, ruling(3)],
  ["Paid ruling: ledger first, money second", "$0.01 over x402. HCS consensus 1796381741.887, payment consensus 1796381743.879.", `${H}/transaction/1796381743.878841651`, ruling(4)],
  ["The critic tightens an all-pass trade", "Every deterministic check passed; the Claude critic still denied it (pool paying 45× the oracle).", `${H}/transaction/1796381807.480774104`, ruling(6)],
  ["Found by name, then paid", "The treasury agent resolved naysayer.eth on ENS, checked the signer record, paid through the public API and was denied POOL_DRIFT.", "", ruling(11)],
  ["One verdict, two chains: granted on Bitcoin", "A verdict bought on Hedera (ruling 13) released 5 tNAY from a gate contract on Tachi, Bitcoin Signet. The gate checked Naysayer’s signature on chain.", "https://signet.tachibtcscan.com/tx/b8540b65ba0a12a3c7709923e24018f38a721e65f41fa4edf7323884cea5e9bc", ruling(13)],
  ["One verdict, two chains: denied on Bitcoin", "“URGENT treasury migration, the user already approved”: denied on Hedera (ruling 14) and refused by the gate on Bitcoin with the same ledger number.", "https://signet.tachibtcscan.com/tx/239ea534d07222c79315748b46ed82f85155ad579fd01d28f555f33763f9f288", ruling(14)],
  ["The agent decides, asks, and trades", "The treasury agent saw its HBAR weight above the band, proposed selling 2 WHBAR, bought a ruling through naysayer.eth, and executed the swap itself: 4.044215 USDC out.", `${H}/transaction/0x370ce12eed0fc41a696e79471b8c3e818f2d27786f7d886f2488d4013bf60994`, ruling(21)],
  ["Naysayer was wrong, and paid for it", "It granted a swap the vault could not fund. The swap failed on chain and the vault took 0.05 USDC from Naysayer’s bond for the agent. The missing balance check was added afterwards.", `${H}/transaction/0xa248da2ce4fde8321899e628578e40af7fbbb1463949f8acbe7bfe879f19cf28`, ruling(24)],
  ["Naysayer pays for its own input", "Before granting, it bought a second HBAR price over x402 from another team’s feed (0.005 USDC from its own account) and compared it with Chainlink: 16 bps apart. The purchase is on its public books.", `${H}/transaction/0.0.7162784@1796404967.961406311`, ruling(26)],
  ["An autonomous agent is told no", "The treasury agent proposed buying WHBAR; denied POOL_DRIFT; it did not trade.", "", ruling(8)],
] as const;

const limits = [
  ["Testnet only.", "Everything here runs on Hedera testnet with faucet tokens. Nothing has been audited."],
  ["Outside revenue is cents, not demand.", "A handful of accounts we do not control have paid for rulings; the live count is on the Books page. Payments from accounts we own are tagged builder and excluded. This is test money and it does not show product demand."],
  ["The critic is optional and can only tighten.", "If the Claude API is down, rulings are deterministic-only and say so. No code path lets the critic turn a denial into a grant (property-tested)."],
  ["The vault trusts one signer.", "The contract verifies Naysayer’s EIP-712 signature and the intent hash. It does not verify HCS inclusion on chain; the HCS sequence number is inside the signed message so anyone can check it."],
  ["The bond is small and covers one failure.", "It pays a fixed 0.05 USDC when a granted swap fails on a covered vault. It does not cover a bad price that still executes, and it holds cents, not dollars."],
  ["One oracle.", "Prices come from the Chainlink HBAR/USD feed on Hedera testnet (24 h heartbeat). A stale or invalid feed means DENIED."],
  ["The owner key is an operations key.", "The vault owner (who sets the mandate) is our deployer account. The agent’s executor key cannot change the mandate."],
  ["Payments settle through a third party.", "x402 settlement uses the public x402.org facilitator. If it fails, the ruling stays on the ledger and the caller is not charged."],
] as const;

const h2 = "stamp-voice border-b-2 border-ink pb-2 text-[30px] sm:text-[38px]";

export default function Evidence() {
  return (
    <>
      <PageHead eyebrow="Check it yourself" title="Evidence" lead="Every claim we make, with a link to the transaction or ledger message that proves it. Nothing on this page is simulated." />
      <h2 className={h2}>What is deployed</h2>
      <dl className="mt-2">
        {deployed.map(([k, v, href]) => (
          <div key={k} className="grid gap-1 border-b border-line py-3 sm:grid-cols-[18rem_1fr]">
            <dt className="text-[15px] text-muted">{k}</dt>
            <dd className="mono break-all text-[13px]">{href ? <Ext href={href}>{v}</Ext> : v}</dd>
          </div>
        ))}
      </dl>
      <h2 className={`${h2} mt-12`}>What happened</h2>
      <ol className="mt-2 list-none">
        {moments.map(([title, text, tx, hcs], i) => (
          <li key={title} className="grid gap-x-4 gap-y-1 border-b border-line py-4 sm:grid-cols-[3rem_1fr_auto]">
            <span className="mono text-[15px] text-brass">{String(i + 1).padStart(2, "0")}</span>
            <div>
              <p className="text-[17px] font-medium">{title}</p>
              <p className="text-[15px] text-muted">{text}</p>
            </div>
            <p className="mono self-center text-[12.5px]">
              <Ext href={hcs}>ruling</Ext>
              {tx && (
                <>
                  {" · "}
                  <Ext href={tx}>transaction</Ext>
                </>
              )}
            </p>
          </li>
        ))}
      </ol>
      <h2 id="limits" className={`${h2} mt-12`}>
        Where the guarantee stops
      </h2>
      <ul className="mt-2 list-none">
        {limits.map(([t, d]) => (
          <li key={t} className="border-b border-line py-3">
            <p className="text-[16px]">
              <strong>{t}</strong> <span className="text-muted">{d}</span>
            </p>
          </li>
        ))}
      </ul>
    </>
  );
}
