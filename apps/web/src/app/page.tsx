import { HomeLive } from "@/ui/home-live";
import { fetchBooks, fetchVerdicts, type BookLine, type Verdict } from "@/lib/hcs";

export const revalidate = 5;

export default async function Home() {
  let verdicts: Verdict[] = [];
  let books: BookLine[] = [];
  let error: string | undefined;
  try {
    [verdicts, books] = await Promise.all([fetchVerdicts(50, { next: { revalidate: 5 } }), fetchBooks(100, { next: { revalidate: 5 } })]);
  } catch (e) {
    error = (e as Error).message;
  }
  const extRev = books.reduce((s, b) => (b.t === "rev" && b.ext ? s + Number(b.amt) : s), 0) / 1e6;
  const intRev = books.reduce((s, b) => (b.t === "rev" && !b.ext ? s + Number(b.amt) : s), 0) / 1e6;
  return <HomeLive initial={verdicts} initialError={error} extRev={extRev} intRev={intRev} />;
}
