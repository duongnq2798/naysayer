import Link from "next/link";
import { Reason, reasonText, type ReasonName } from "@naysayer/core/reasons";
import { PageHead, Ext } from "@/ui/page-head";
import { CONFIG } from "@/lib/hcs";

export const metadata = {
  title: "Docs · NAYSAYER",
  description: "How a ruling is made, what to send, what comes back, the reason codes, on-chain enforcement, the bond, ENS discovery and the ledger formats.",
};

const SECTIONS = [
  ["start", "Quick start"],
  ["ruling", "How a ruling is made"],
  ["intent", "What you send"],
  ["response", "What comes back"],
  ["reasons", "Reason codes"],
  ["enforce", "Enforcing it on chain"],
  ["bond", "The bond"],
  ["discover", "Finding Naysayer"],
  ["ledger", "Ledger formats"],
  ["addresses", "Addresses"],
  ["faq", "Questions"],
] as const;

const h2 = "stamp-voice scroll-mt-24 border-b-2 border-ink pb-2 text-[30px] sm:text-[38px]";
const p = "mt-3 max-w-[68ch] text-[16px] leading-relaxed";
const code = "mono text-[13.5px]";

function Code({ children }: { children: string }) {
  return (
    <pre className="mono mt-3 overflow-x-auto rounded-md border border-line bg-surface p-4 text-[12.5px] leading-relaxed">
      <code>{children}</code>
    </pre>
  );
}

function Rows({ rows, k = "14rem" }: { rows: [React.ReactNode, React.ReactNode][]; k?: string }) {
  return (
    <dl className="mt-3">
      {rows.map(([a, b], i) => (
        <div key={i} className="grid gap-1 border-b border-line py-2.5 sm:grid-cols-[var(--k)_1fr]" style={{ ["--k" as string]: k }}>
          <dt className="mono text-[13px]">{a}</dt>
          <dd className="text-[15px] text-muted">{b}</dd>
        </div>
      ))}
    </dl>
  );
}

export default function Docs() {
  const api = CONFIG.apiUrl;
  const H = CONFIG.hashscan;
  const reasons = (Object.entries(Reason) as [ReasonName, number][]).sort((a, b) => a[1] - b[1]);
  return (
    <>
      <PageHead
        eyebrow="Documentation"
        title="How it works"
        lead="Naysayer rules on one question: should this agent make this trade, right now? This page covers what to send, what comes back, how a ruling is decided, and how a contract enforces it."
      />
      <div className="grid gap-10 lg:grid-cols-[13rem_1fr]">
        <nav aria-label="On this page" className="hidden lg:block">
          <ol className="sticky top-24 space-y-1.5 border-l border-line pl-4 text-[14px]">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a href={`#${id}`} className="text-muted hover:text-ink">
                  {label}
                </a>
              </li>
            ))}
          </ol>
        </nav>

        <div className="min-w-0 space-y-14">
          <section>
            <h2 id="start" className={h2}>
              Quick start
            </h2>
            <p className={p}>
              You need a Hedera <strong>testnet</strong> account associated with USDC <span className={code}>0.0.429274</span> and a little test USDC from faucet.circle.com
              (enter the <span className={code}>0.0.x</span> account ID). Each ruling costs one cent.
            </p>
            <Code>{`npm i naysayer`}</Code>
            <Code>{`import { Naysayer } from "naysayer";

const ns = await Naysayer.fromEns("naysayer.eth", {
  payer: { accountId: "0.0.YOUR_ACCOUNT", privateKey: process.env.HEDERA_PRIVATE_KEY },
});

const v = await ns.check({
  kind: "SWAP_EXACT_IN",
  tokenIn:  "0x0000000000000000000000000000000000003ad2", // WHBAR 0.0.15058
  tokenOut: "0x0000000000000000000000000000000000001549", // USDC  0.0.5449
  amountIn: "100000000",   // 1 WHBAR, 8 decimals
  minAmountOut: "48000",   // your floor in USDC, 6 decimals
  target: "0x0000000000000000000000000000000000159398",   // SaucerSwap V2 router
});

if (!v.granted) console.log("NAY:", v.reasonName, v.hcs.url);`}</Code>
            <p className={p}>
              Prefer MCP? <span className={code}>npx naysayer-mcp</span> exposes one tool, <span className={code}>naysayer_check_action</span>. No account yet? File a free preset
              motion on the <Link className="underline underline-offset-2" href="/#file-h">home page</Link>.
            </p>
          </section>

          <section>
            <h2 id="ruling" className={h2}>
              How a ruling is made
            </h2>
            <ol className="mt-3 max-w-[68ch] list-decimal space-y-2 pl-5 text-[16px] leading-relaxed">
              <li>
                <strong>Validate.</strong> A malformed request is rejected with 400 before any payment is asked for.
              </li>
              <li>
                <strong>Verify the payment</strong> ($0.01 USDC over x402 on <span className={code}>hedera:testnet</span>). It is checked, not yet taken.
              </li>
              <li>
                <strong>Deterministic checks.</strong> Token IDs against an allowlist (never names), the target, caps, oracle freshness, slippage against the oracle, the real
                pool quote against the oracle, and whether the vault can fund the trade. When everything else passes, Naysayer buys a second, independent HBAR price over x402 from a third-party feed and denies if it is more than 2% away from Chainlink. If the intent names a vault, the vault&rsquo;s own <span className={code}>preview</span>{" "}
                is the source of truth for its mandate.
              </li>
              <li>
                <strong>The critic.</strong> A Claude model reads the result. The agent&rsquo;s memo and token names are fenced as untrusted data. The critic can turn GRANTED
                into DENIED; no code path lets it do the reverse. It is skipped when a hard rule already denies and there is nothing untrusted to read.
              </li>
              <li>
                <strong>Write the ruling to Hedera Consensus Service</strong> and wait for its sequence number.
              </li>
              <li>
                <strong>Sign</strong> the ruling (EIP-712). The signature includes the ledger sequence number, so it commits to that ledger entry.
              </li>
              <li>
                <strong>Settle the payment.</strong> If the ledger write failed, the request ends with 503 and nothing is charged.
              </li>
              <li>
                <strong>Record the fee</strong> on the public books.
              </li>
            </ol>
          </section>

          <section>
            <h2 id="intent" className={h2}>
              What you send
            </h2>
            <p className={p}>
              <span className={code}>POST {api}/v1/verdict</span> with <span className={code}>{`{ "intent": { … } }`}</span>. Amounts are decimal strings in the token&rsquo;s smallest
              units.
            </p>
            <Rows
              rows={[
                ["kind", <>&ldquo;SWAP_EXACT_IN&rdquo; or &ldquo;TRANSFER&rdquo;</>],
                ["tokenIn, tokenOut", "EVM addresses. On Hedera these are the long-zero form of the token ID. tokenOut is omitted for a transfer."],
                ["amountIn, minAmountOut", "What you spend, and the least you accept. For a swap the minimum must be at or above the oracle price less the allowed slippage."],
                ["target", "The router (swap) or the recipient (transfer)."],
                ["poolFee", "Pool fee tier, default 3000."],
                ["deadline", "Unix seconds. The SDK sets five minutes from now if you leave it out."],
                ["chain, vault, nonce", <>Optional. Name a NaysayerVault (Hedera) or NaysayerGate (<span className={code}>tachi:signet</span>) and its current nonce to get a ruling that contract will accept. Without a vault, the ruling is advisory against the default mandate.</>],
                ["memo", "Up to 280 characters: why the agent wants this. Always treated as untrusted text. It is not part of the intent hash."],
              ]}
            />
          </section>

          <section>
            <h2 id="response" className={h2}>
              What comes back
            </h2>
            <Rows
              rows={[
                ["granted, reason, reasonName", "The ruling and its primary reason."],
                ["codes[]", "Every reason that applied, in order."],
                ["checks[]", "Each check with the numbers it used: oracle price and age, the slippage floor, the pool quote."],
                ["critic", "Model, vote and rationale, or why it was skipped or unavailable."],
                ["hcs", "Topic, sequence number and a HashScan link to the ledger entry."],
                ["verdict, sig, signer", "The EIP-712 ruling, its signature and the signing address. The SDK verifies these and returns signatureValid."],
                ["payment", "The x402 settlement transaction."],
              ]}
            />
            <p className={p}>
              HTTP status: <span className={code}>200</span> ruling returned (granted or denied) · <span className={code}>400</span> bad input, not charged ·{" "}
              <span className={code}>402</span> payment required or not valid · <span className={code}>503</span> ledger or RPC unavailable, not charged.
            </p>
          </section>

          <section>
            <h2 id="reasons" className={h2}>
              Reason codes
            </h2>
            <p className={p}>The same numbers are used by the API, the SDK, the ledger and the contracts. Codes 32 and above come from the critic and exist off chain only, though a signed denial can carry them into a vault&rsquo;s event.</p>
            <div className="overflow-x-auto">
              <table className="mt-3 w-full min-w-[34rem] border-collapse text-left">
                <thead className="mono text-[12.5px] text-muted">
                  <tr className="border-b border-line">
                    <th className="py-2 pr-4 font-normal">code</th>
                    <th className="py-2 pr-4 font-normal">name</th>
                    <th className="py-2 font-normal">meaning</th>
                  </tr>
                </thead>
                <tbody>
                  {reasons.map(([name, n]) => (
                    <tr key={name} className="border-b border-line align-top">
                      <td className="mono py-2 pr-4 text-[13px] text-brass">{n}</td>
                      <td className="mono py-2 pr-4 text-[13px]">{name}</td>
                      <td className="py-2 text-[15px] text-muted">{reasonText[name]}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </section>

          <section>
            <h2 id="enforce" className={h2}>
              Enforcing it on chain
            </h2>
            <p className={p}>
              A ruling you can ignore is advice. <strong>NaysayerVault</strong> holds an agent&rsquo;s tokens and makes the ruling binding. The owner sets a mandate (token and target
              allowlists, per-trade and daily caps, the oracle and its maximum age, maximum slippage, a cooldown). The agent&rsquo;s key can only call{" "}
              <span className={code}>execute(intent, verdict, sig)</span>; it cannot change the mandate, withdraw or pause.
            </p>
            <ul className="mt-3 max-w-[68ch] list-disc space-y-1.5 pl-5 text-[16px]">
              <li>The vault runs its own checks first, in a fixed order, then requires a fresh GRANTED ruling for that exact intent, chain and vault.</li>
              <li>
                A refusal does not revert. It emits <span className={code}>Decision(intentHash, false, reason, hcsSeq, …)</span>, so every &ldquo;no&rdquo; is a transaction anyone can
                inspect.
              </li>
              <li>A valid signed DENIED ruling is enforced with Naysayer&rsquo;s own reason.</li>
              <li>The owner can pause the vault at any time.</li>
            </ul>
            <p className={p}>
              <strong>NaysayerGate</strong> is the lean version on Tachi (Bitcoin Signet): the same ruling, the same signature check, and its event carries the Hedera ledger
              number. One verdict, two chains.
            </p>
          </section>

          <section>
            <h2 id="bond" className={h2}>
              The bond
            </h2>
            <p className={p}>
              A guard that is never wrong when it says no, and never pays when it says yes, has no reason to be careful. So Naysayer locks part of what it earns in{" "}
              <strong>NaysayerBond</strong>. If it grants a trade and the covered vault then cannot execute it (the swap fails), the vault claims a fixed payout for the agent
              from the bond, inside the same transaction.
            </p>
            <Rows
              rows={[
                ["payout", "0.05 USDC per failed granted ruling: five times the fee."],
                ["who can claim", "Only a vault the bond covers, from inside its own execute. The bond re-checks the ruling: Naysayer's signature for that vault, GRANTED, matching the intent."],
                ["how often", "Once per ledger entry."],
                ["withdrawals", "Naysayer can add to the bond at any time. Taking money out waits 24 hours, so the bond cannot vanish just before a claim."],
                ["what it does not cover", "A trade that executes at a poor but permitted price, or any loss outside a covered vault."],
              ]}
            />
            <p className={p}>
              It has paid once. Ruling <Link className="underline underline-offset-2" href="/ruling/24">№ 0024</Link> granted a swap the vault could not fund; the swap failed
              and the agent received 0.05 USDC (<Ext href={`${H}/transaction/0xa248da2ce4fde8321899e628578e40af7fbbb1463949f8acbe7bfe879f19cf28`}>transaction</Ext>). The missing
              check was added the same hour.
            </p>
          </section>

          <section>
            <h2 id="discover" className={h2}>
              Finding Naysayer
            </h2>
            <p className={p}>
              The name <span className={code}>naysayer.eth</span> (ENSv2, Sepolia) carries what an agent needs: where to call, who signs, where the record lives, and whom to pay.
              The SDK resolves the endpoint from the name and stops if the endpoint&rsquo;s signer differs from the one under the name.
            </p>
            <Rows
              rows={[
                ["agent-endpoint[web]", "The API base URL (ENSIP-26)."],
                ["agent-context", "One paragraph: what it does, the price, the ledger topic."],
                ["agent-registration[…][265]", "ENSIP-25: links the name to Naysayer's ERC-8004 identity (agentId 265) in the IdentityRegistry on Hedera testnet."],
                ["naysayer.verdict-signer", "The EIP-712 signing address rulings must recover to."],
                ["naysayer.hcs-verdicts", "The HCS topic that holds the rulings."],
                ["naysayer.pay-to", "The Hedera account that receives fees."],
              ]}
            />
            <p className={p}>
              The same facts are served at <Ext href={`${api}/.well-known/agent.json`}>/.well-known/agent.json</Ext>. Live values are on the{" "}
              <Link className="underline underline-offset-2" href="/integrate">Integrate</Link> page.
            </p>
          </section>

          <section>
            <h2 id="ledger" className={h2}>
              Ledger formats
            </h2>
            <p className={p}>Both topics hold compact JSON, one HCS chunk each (at most 1,024 bytes). Only Naysayer&rsquo;s key can write to them.</p>
            <p className="mono mt-4 text-[13px] text-brass">verdicts · {CONFIG.verdictsTopic}</p>
            <Code>{`{"v":1,"t":"verdict","id":"<uuid>","ih":"0x<intent hash>","chain":"hedera:testnet",
 "vault":"0x…","caller":"0.0.x","g":false,"r":3,"rn":"TOKEN_NOT_ALLOWLISTED","c":[3,33],
 "crit":"haiku:DENY","a":"SWAP 0.0.15058>0.0.11692495 in=100000000 min=1",
 "d":"<numbers of the first failing check>","cr":"<the critic's rationale>",
 "px":"10000@0.0.429274","ts":1796401595}`}</Code>
            <p className="mono mt-4 text-[13px] text-brass">books · {CONFIG.booksTopic}</p>
            <Code>{`{"v":1,"t":"rev","amt":"10000","asset":"0.0.429274","from":"0.0.x","ext":true,"tx":"…","ref":"verdict:24"}
{"v":1,"t":"cost","amt":"0.000268","unit":"USD","what":"inference:claude-haiku-5-5 (…)","ref":"verdict:24"}
{"v":1,"t":"cost","amt":"50000","asset":"0.0.429274","what":"bond payout: …","tx":"0x…","ref":"verdict:24"}`}</Code>
            <p className={p}>
              <span className={code}>ext:false</span> marks a payment from an account we own. Those lines are never counted as revenue.
            </p>
          </section>

          <section>
            <h2 id="addresses" className={h2}>
              Addresses
            </h2>
            <Rows
              k="16rem"
              rows={[
                ["NaysayerVault (Hedera testnet)", <Ext key="v" href={`${H}/contract/${CONFIG.vaultId}`}>{`${CONFIG.vaultId} · ${CONFIG.vaultAddress}`}</Ext>],
                ["NaysayerBond", <Ext key="b" href={`${H}/contract/${CONFIG.bondId}`}>{`${CONFIG.bondId} · ${CONFIG.bondAddress}`}</Ext>],
                ["HCS verdicts / books", <><Ext href={`${H}/topic/${CONFIG.verdictsTopic}`}>{CONFIG.verdictsTopic}</Ext> / <Ext href={`${H}/topic/${CONFIG.booksTopic}`}>{CONFIG.booksTopic}</Ext></>],
                ["Fee account", <Ext key="f" href={`${H}/account/${CONFIG.naysayerAccount}`}>{CONFIG.naysayerAccount}</Ext>],
                ["Verdict signer", CONFIG.signer],
                ["ERC-8004 identity", "agentId 265 · IdentityRegistry 0x8004A818BFB912233c491871b3d84c89A494BD9e (Hedera testnet)"],
                ["Second price source", "Vouch x402 feed, usevouch.fly.dev (a third party): 0.005 USDC per purchase, paid by Naysayer"],
                ["NaysayerGate (Tachi Signet)", "0xecdb36f2fd40e3d76a2409809326c2fc86c32de1"],
                ["ENS", "naysayer.eth (ENSv2, Sepolia) · resolver 0xd1d4b7d03ee56d799d16c069c0cdb0a54623ca90"],
                ["Tokens", "WHBAR 0.0.15058 · USDC (SaucerSwap) 0.0.5449 · USDC (Circle, fee asset) 0.0.429274"],
              ]}
            />
          </section>

          <section>
            <h2 id="faq" className={h2}>
              Questions
            </h2>
            <Rows
              k="18rem"
              rows={[
                ["Why pay someone else to check my agent?", "A check your agent runs on itself leaves no record and binds nobody. A separate, signed ruling can be required by a vault the agent does not control, and audited later."],
                ["Can the AI approve something the rules reject?", "No. The model can only make a ruling stricter. This is enforced by a small pure function with property tests."],
                ["What if Naysayer is down?", "A vault that requires rulings will refuse to trade. That is the safe failure. The owner can change the mandate if they want to trade without rulings."],
                ["What if Naysayer is wrong?", "A wrong “no” costs you a missed trade and one cent. A wrong “yes” on a covered vault that then fails costs Naysayer five cents from its bond."],
                ["Is this production ready?", <>No. Testnet only, one oracle, one signer key, no audit. See <Link className="underline underline-offset-2" href="/evidence#limits">the limits</Link>.</>],
              ]}
            />
          </section>
        </div>
      </div>
    </>
  );
}
