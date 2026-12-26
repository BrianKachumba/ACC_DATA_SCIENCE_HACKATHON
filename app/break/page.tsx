import type { Metadata } from "next";
import Link from "next/link";
import BreakIt from "./BreakIt";

export const metadata: Metadata = { title: "Try to break it" };

export default function BreakPage() {
  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <p className="text-xs uppercase tracking-wide text-muted">Accountability</p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight">Try to break it</h1>
        <p className="mt-2 text-muted">
          HakiLens doesn&apos;t rely on the AI behaving well. Fixed checks sit before and after it. Here you can run those checks yourself: type the worst answer an AI could give, or
          an attack a complainant might try, and see exactly what gets through. No AI is called and nothing is stored.
        </p>
      </div>
      <BreakIt />
      <p className="text-sm text-muted">
        These are the same functions the app uses. For the measured results (48 systematic attacks through the real AI, 28 worst-case answers, and the same questions sent to a
        plain AI with no safeguards) see the <Link href="/evals" className="underline">evaluation scorecard</Link>.
      </p>
    </div>
  );
}
