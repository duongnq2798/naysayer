import type { Metadata } from "next";
import Link from "next/link";
import "./globals.css";
import { CONFIG } from "@/lib/hcs";
import { ThemeToggle } from "@/ui/theme-toggle";

export const metadata: Metadata = {
  metadataBase: new URL("https://naysayer.vercel.app"),
  openGraph: { siteName: "NAYSAYER", type: "website" },
  twitter: { card: "summary_large_image" },
  title: "NAYSAYER · the agent that gets paid to say no",
  description: "Paid pre-trade rulings for autonomous agents. Every ruling is on Hedera Consensus Service before the money moves.",
};

const NAV = [
  { href: "/", label: "Docket" },
  { href: "/cases", label: "Cases" },
  { href: "/vault", label: "Vault" },
  { href: "/books", label: "Books" },
  { href: "/evidence", label: "Evidence" },
  { href: "/docs", label: "Docs" },
  { href: "/integrate", label: "Integrate" },
];

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        {/* Apply a remembered theme before first paint, so the page never flashes the wrong one. */}
        <script dangerouslySetInnerHTML={{ __html: 'try{if(localStorage.getItem("naysayer-theme")==="dark")document.documentElement.dataset.theme="dark"}catch(e){}' }} />
      </head>
      <body>
        {/* Proof line: where the guarantee lives, with a link to check it. */}
        <div className="mono border-b border-line bg-surface-2 px-4 py-1 text-[12px] leading-4 text-muted sm:px-6">
          <span className="hidden sm:inline">Every ruling below is a message on Hedera Consensus Service, topic </span>
          <span className="sm:hidden">Rulings live on HCS topic </span>
          <a className="text-ink underline underline-offset-2" href={`${CONFIG.hashscan}/topic/${CONFIG.verdictsTopic}`} target="_blank" rel="noreferrer">
            {CONFIG.verdictsTopic}
          </a>
          <span> · testnet · </span>
          <Link className="text-ink underline underline-offset-2" href="/evidence#limits">
            limits
          </Link>
        </div>
        <header className="sticky top-0 z-10 border-b border-line bg-bg">
          <div className="mx-auto flex max-w-[72rem] items-center gap-2 px-4 py-3 sm:gap-4 sm:px-6">
            <Link href="/" className="stamp-voice mr-auto text-[22px] tracking-wide text-ink sm:text-[26px]" aria-label="Naysayer home">
              NAY<span className="text-nay">/</span>SAYER
            </Link>
            <nav aria-label="Main" className="flex min-w-0 overflow-x-auto whitespace-nowrap text-[13px] sm:gap-2 sm:text-[14px]">
              {NAV.map((n) => (
                <Link key={n.href} href={n.href} className={`rounded px-1.5 py-1.5 text-muted hover:bg-surface-2 hover:text-ink sm:px-2 ${n.href === "/" ? "hidden sm:block" : ""}`}>
                  {n.label}
                </Link>
              ))}
            </nav>
            <ThemeToggle />
          </div>
        </header>
        <main className="mx-auto max-w-[72rem] px-4 pb-24 sm:px-6">{children}</main>
        <footer className="border-t border-line">
          <div className="mx-auto flex max-w-[72rem] flex-wrap justify-between gap-2 px-4 py-6 text-[13px] text-muted sm:px-6">
            <span>Built from scratch at ETHGlobal Agentic Markets 2026 · Hedera testnet</span>
            <span>No trackers · No cookies · Data read live from the Hedera Mirror Node</span>
          </div>
        </footer>
      </body>
    </html>
  );
}
