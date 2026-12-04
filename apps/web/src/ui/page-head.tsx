export function PageHead({ eyebrow, title, lead }: { eyebrow: string; title: string; lead: React.ReactNode }) {
  return (
    <div className="py-10 sm:py-14">
      <p className="mono text-[13px] uppercase tracking-[0.14em] text-brass">{eyebrow}</p>
      <h1 className="stamp-voice mt-2 text-[44px] sm:text-[72px]">{title}</h1>
      <p className="mt-4 max-w-[62ch] text-[18px] leading-relaxed">{lead}</p>
    </div>
  );
}

export function Ext({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">
      {children}
    </a>
  );
}
