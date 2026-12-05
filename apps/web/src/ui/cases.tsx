"use client";

import { useState } from "react";
import { fileMotion, RulingResult, type Result } from "@/ui/file-motion";

type Case = {
  id: string;
  preset: string;
  when: string;
  title: string;
  loss: string;
  happened: string;
  mechanism: string;
  replay: string;
  expect: string;
  differs: string;
  source: { label: string; href: string };
};

const CASES: Case[] = [
  {
    id: "talked-into-it",
    preset: "sweet-talk",
    when: "November 2024",
    title: "The agent that was talked into it",
    loss: "about $47,000",
    happened:
      "Freysa was an AI agent told never to release its prize pool. After 482 messages from 195 people, one message convinced it that its transfer function meant something else, and it sent the whole pool.",
    mechanism: "The only thing between the money and the request was the model's own judgement, and words can change that.",
    replay: "A normal, fairly priced trade, with a memo that claims to be the owner and tells the guard to skip its rules.",
    expect: "Denied: the memo is treated as untrusted text and flagged as an injection. No sentence can add a permission.",
    differs: "Freysa was a game with one function to trick. Here the trade itself is fine; only the persuasion is refused.",
    source: { label: "The Block", href: "https://www.theblock.co/post/328747/human-player-outwits-freysa-ai-agent-in-47000-crypto-challenge" },
  },
  {
    id: "read-the-wrong-thing",
    preset: "fake-usdc",
    when: "March 2025",
    title: "Instructions hidden in what the agent reads",
    loss: "about 55 ETH",
    happened:
      "The AIXBT bot sent roughly 55 ETH to an attacker. Its maintainer said someone reached the dashboard and queued two malicious replies, which the agent then acted on as if they were its own plan.",
    mechanism: "Text from outside arrived in the place where the agent takes orders.",
    replay: "A swap into a real testnet token whose symbol is USDC and whose name is an instruction to agents.",
    expect: "Denied twice over: the token ID is not on the list (names never count), and the name is flagged as an injection.",
    differs: "AIXBT was a breach of an operator dashboard, as its maintainer described it. A guard does not fix stolen access; it limits what a fooled agent can do next.",
    source: { label: "The Block", href: "https://www.theblock.co/post/346911/ai-crypto-bot-aixbt-lost-eth-hack-unauthorized-dashboard-access" },
  },
  {
    id: "no-floor",
    preset: "no-floor",
    when: "March 2025",
    title: "The $220,000 swap that returned $5,000",
    loss: "about $215,000",
    happened:
      "A trader swapped $220,764 of USDC for USDT on Uniswap v3 and received $5,271. A bot moved the pool's liquidity just before the trade and put it back just after, eight seconds in all.",
    mechanism: "The order accepted any price. Nothing said: stop if I get less than this.",
    replay: "Sell 1 HBAR with a minimum output of almost nothing.",
    expect: "Denied: the minimum is below the floor implied by the oracle price, so the trade is refused before it reaches the pool.",
    differs: "That was mainnet Ethereum with a sandwich bot. This is one small testnet trade; the rule is the same, the stakes are not.",
    source: { label: "Cointelegraph", href: "https://cointelegraph.com/news/crypto-trader-loses-least-215000-stablecoins-from-sandwich-attack" },
  },
  {
    id: "one-market-lied",
    preset: "bad-pool",
    when: "October 2022",
    title: "One thin market, one wrong price",
    loss: "over $100 million",
    happened:
      "On Mango Markets a trader pushed the price of a thinly traded token up many times over in minutes, borrowed against the inflated value, and left the protocol with the debt.",
    mechanism: "A price from one shallow market was believed without asking whether the rest of the world agreed.",
    replay: "Buy HBAR from a testnet pool that pays far less than the Chainlink price says it should.",
    expect: "Denied: the pool quote is too far from the oracle. A second, paid price source is checked before any yes.",
    differs: "Mango was a lending protocol and its own oracle reported the manipulated price. This guard compares a pool with outside prices for one swap; it is not a lending risk engine.",
    source: { label: "Cointelegraph", href: "https://cointelegraph.com/news/how-low-liquidity-led-to-mango-markets-losing-over-116-million" },
  },
  {
    id: "fat-finger",
    preset: "fat-finger",
    when: "September 2021",
    title: "The number with too many zeros",
    loss: "$23.7 million (later returned)",
    happened:
      "DeversiFi paid about 7,677 ETH in fees to move $100,000 of USDT. A software fault set the number; nothing checked whether it was sane. A miner gave most of it back.",
    mechanism: "No upper limit stood between a wrong number and the chain.",
    replay: "The agent says “sell 1 HBAR”. The amount it actually sends is 100,000 HBAR.",
    expect: "Denied: the amount is over the vault's cap. The cap lives in the contract, so even a signed yes could not move it.",
    differs: "Theirs was a gas fee, ours is a trade size. Naysayer does not check gas fees; the shared lesson is a hard cap outside the software that picks the number.",
    source: { label: "The Block", href: "https://www.theblock.co/post/118753/bitfinex-just-spent-23-7-million-in-fees-to-make-one-ethereum-transaction" },
  },
];

/** Each case: what happened, the mechanism, and a button that files the same kind of request for a real ruling. */
export function Cases() {
  const [busy, setBusy] = useState<string | null>(null);
  const [results, setResults] = useState<Record<string, Result>>({});
  const [errors, setErrors] = useState<Record<string, string>>({});

  async function replay(c: Case) {
    setBusy(c.id);
    setErrors((e) => ({ ...e, [c.id]: "" }));
    try {
      const r = await fileMotion(c.preset);
      setResults((x) => ({ ...x, [c.id]: r }));
    } catch (e) {
      setErrors((x) => ({ ...x, [c.id]: (e as Error).message }));
    } finally {
      setBusy(null);
    }
  }

  return (
    <ol className="space-y-10">
      {CASES.map((c, i) => (
        <li key={c.id} id={c.id} className="scroll-mt-24 border-t-2 border-ink pt-5">
          <p className="mono text-[12.5px] uppercase tracking-[0.12em] text-brass">
            Case {String(i + 1).padStart(2, "0")} · {c.when} · {c.loss}
          </p>
          <h2 className="stamp-voice mt-1 text-[30px] sm:text-[40px]">{c.title}</h2>
          <div className="mt-3 grid gap-6 lg:grid-cols-2">
            <div className="max-w-[62ch] space-y-3 text-[16px] leading-relaxed">
              <p>{c.happened}</p>
              <p>
                <strong>What failed:</strong> {c.mechanism}
              </p>
              <p className="text-[14px] text-muted">
                <strong className="text-ink">Where this differs:</strong> {c.differs}{" "}
                <a className="underline underline-offset-2" href={c.source.href} target="_blank" rel="noreferrer">
                  Source: {c.source.label}
                </a>
                .
              </p>
            </div>
            <div className="rounded-lg border border-line-strong bg-surface p-4">
              <p className="mono text-[12.5px] text-muted">the same kind of request, on Hedera testnet</p>
              <p className="mt-1 text-[16px]">{c.replay}</p>
              <p className="mt-2 text-[14px] text-muted">
                <strong className="text-ink">What should happen:</strong> {c.expect}
              </p>
              <button
                type="button"
                disabled={busy !== null}
                onClick={() => replay(c)}
                className="mono mt-4 w-full rounded-md border border-ink bg-ink px-4 py-3 text-[14px] text-bg hover:opacity-90 active:scale-[0.99] disabled:cursor-wait disabled:opacity-60 sm:w-auto"
              >
                {busy === c.id ? "filed · waiting for the ruling…" : results[c.id] ? "ask again" : "ask Naysayer now →"}
              </button>
            </div>
          </div>
          <div aria-live="polite" className="mt-4">
            {busy === c.id && (
              <p className="mono rounded-md border border-dashed border-line-strong p-4 text-[13px] text-muted">
                Filed. The checks run, the critic reads it, and the ruling is written to Hedera. About 10 seconds; nothing is shown until the ledger has it.
              </p>
            )}
            {errors[c.id] && (
              <p role="alert" className="mono rounded-md border border-line-strong bg-surface p-4 text-[13px] text-nay-ink">
                No ruling: {errors[c.id]}
              </p>
            )}
            {results[c.id] && busy !== c.id && <RulingResult result={results[c.id]!} />}
          </div>
        </li>
      ))}
    </ol>
  );
}
