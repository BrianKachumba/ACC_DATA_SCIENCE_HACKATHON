// Supervisor warnings on the queue and analytics pages. Complaints received, never findings.
import Link from "next/link";
import { warningText, type SupervisorWarning } from "@/lib/warnings";

export function SupervisorWarnings({ warnings }: { warnings: SupervisorWarning[] }) {
  return (
    <section aria-labelledby="sup-warnings" className="rounded-2xl bg-warn-soft p-4 ring-1 ring-warn/30">
      <h2 id="sup-warnings" className="font-serif text-base font-semibold text-ink">
        {warnings.length === 1 ? "1 pattern worth a look" : `${warnings.length} patterns worth a look`}
      </h2>
      <p className="text-xs text-muted">
        Several complaints naming the same advocate (by LSK number) in a short time. These are complaints received, not findings;
        none of them has been decided. Visible to supervisors only.
      </p>
      <p className="mt-1 text-xs text-muted">
        &quot;Statistically unusual&quot; means the count would happen by chance less than 1 time in 20 even after allowing for checking every practising advocate (Poisson test, Bonferroni
        correction). It assumes every advocate has a similar number of clients; a busy practice is named more often for that reason alone. It is a reason to look, never a conclusion.
      </p>
      <ul className="mt-2 space-y-1 text-sm">
        {warnings.map((w) => (
          <li key={w.lsk}>
            {warningText(w)}{" "}
            <Link href={`/acc?q=${encodeURIComponent(w.lsk)}`} className="text-brand underline">
              See them
            </Link>{" "}
            <span className="text-xs text-muted">
              ({w.first} to {w.last})
            </span>{" "}
            <span
              className={`rounded-full px-2 py-0.5 text-[11px] font-medium ${w.stats.unusual ? "bg-card text-warn ring-1 ring-warn/40" : "bg-card text-muted ring-1 ring-line"}`}
              title={`Expected about ${w.stats.expected.toFixed(4)} complaints per advocate in ${w.windowDays} days if complaints fell evenly across practising advocates. Chance of ${w.count} or more: p = ${w.stats.pValue.toExponential(1)}; after allowing for checking every advocate: ${w.stats.adjustedP < 0.001 ? "< 0.001" : w.stats.adjustedP.toFixed(3)}.`}
            >
              {w.stats.unusual ? "Statistically unusual volume" : "Within chance"}
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
