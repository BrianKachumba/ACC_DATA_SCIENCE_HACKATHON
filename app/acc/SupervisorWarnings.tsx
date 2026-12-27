// Supervisor warnings on the queue and analytics pages. Complaints received, never findings.
import Link from "next/link";
import { warningText, type SupervisorWarning } from "@/lib/warnings";

const SHOWN = 2;

/** One sentence. With many kinds of complaint, the list of kinds goes under "How this is worked out". */
const headline = (w: SupervisorWarning) => (w.categories.length <= 2 ? warningText(w) : warningText({ ...w, categories: [] }));

function Row({ w }: { w: SupervisorWarning }) {
  return (
    <li className="flex flex-wrap items-center justify-between gap-x-6">
      <p className="min-w-0 flex-[1_1_20rem]">
        <strong className="font-semibold">{headline(w)}</strong> {w.stats.unusual ? "That is more than chance would explain." : "Chance alone could explain this."}
      </p>
      <Link href={`/acc?q=${encodeURIComponent(w.lsk)}`} className="inline-flex min-h-10 items-center font-semibold text-warn underline underline-offset-2">
        See all {w.count}
      </Link>
    </li>
  );
}

export function SupervisorWarnings({ warnings }: { warnings: SupervisorWarning[] }) {
  const more = warnings.slice(SHOWN);
  return (
    <section aria-labelledby="sup-warnings" className="rounded-2xl bg-warn-soft px-5 py-4 text-[15px]">
      <h2 id="sup-warnings" className="sr-only">Patterns worth a look</h2>
      <ul className="space-y-2">{warnings.slice(0, SHOWN).map((w) => <Row key={w.lsk} w={w} />)}</ul>
      {more.length > 0 && (
        <details>
          <summary className="cursor-pointer py-1 font-semibold text-warn">{more.length} more</summary>
          <ul className="space-y-2">{more.map((w) => <Row key={w.lsk} w={w} />)}</ul>
        </details>
      )}
      <details className="mt-1 text-[13px]">
        <summary className="cursor-pointer py-1">Complaints received, not findings. How this is worked out</summary>
        <div className="mt-1 max-w-4xl space-y-1.5 text-ink">
          <p>
            These are complaints naming the same advocate (by LSK number) in a short time. None has been decided. Only supervisors see this. A Poisson test asks how often the count would happen by chance if
            complaints fell evenly across practising advocates, corrected (Bonferroni) for checking every one of them. It assumes every advocate has a similar number of clients; a busy practice is named more
            often for that reason alone. It is a reason to look, never a conclusion.
          </p>
          <ul className="list-disc pl-5">
            {warnings.map((w) => (
              <li key={w.lsk}>
                {warningText(w)} From {w.first} to {w.last}. Expected about {w.stats.expected.toFixed(4)}, received {w.count}. Chance of that many or more, for one advocate: {w.stats.pValue.toExponential(1)}; for any
                advocate: {w.stats.adjustedP < 0.001 ? "less than 0.001" : w.stats.adjustedP.toFixed(3)}.
              </li>
            ))}
          </ul>
        </div>
      </details>
    </section>
  );
}
