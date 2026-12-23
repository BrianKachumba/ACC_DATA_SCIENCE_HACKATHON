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
      <ul className="mt-2 space-y-1 text-sm">
        {warnings.map((w) => (
          <li key={w.lsk}>
            {warningText(w)}{" "}
            <Link href={`/acc?q=${encodeURIComponent(w.lsk)}`} className="text-brand underline">
              See them
            </Link>{" "}
            <span className="text-xs text-muted">
              ({w.first} to {w.last})
            </span>
          </li>
        ))}
      </ul>
    </section>
  );
}
