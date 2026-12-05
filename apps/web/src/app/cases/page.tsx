import Link from "next/link";
import { PageHead } from "@/ui/page-head";
import { Cases } from "@/ui/cases";

export const metadata = {
  title: "Cases · NAYSAYER",
  description: "Five well-known ways money was lost to a fooled agent, a missing limit or a wrong price, and the same kind of request filed with Naysayer on testnet for a real ruling.",
};

export default function CasesPage() {
  return (
    <>
      <PageHead
        eyebrow="Cases"
        title="Five losses. One question."
        lead={
          <>
            Each of these is a public, well-reported loss. Naysayer did not exist then and stopped none of them. What we can do is file the <em>same kind of request</em> on
            Hedera testnet and show you the ruling: real checks, a real ledger entry, and the reason in plain words.
          </>
        }
      />
      <p className="mb-10 max-w-[62ch] rounded-md border border-line bg-surface p-4 text-[15px]">
        <strong>Read this first.</strong> A replay here is a small testnet trade that shares one mechanism with the incident. It is not a simulation of the incident, and it does not
        prove the loss would have been prevented. Each case says where it differs. Free demo rulings are labelled as such on the ledger and never count as revenue; see the{" "}
        <Link className="underline underline-offset-2" href="/evidence#limits">
          limits
        </Link>
        .
      </p>
      <Cases />
    </>
  );
}
