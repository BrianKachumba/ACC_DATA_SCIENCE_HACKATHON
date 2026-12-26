// The obedient-model test on the scorecard (lib/evals/obedient.ts).
import { Card } from "@/components/ui";
import type { ReportV2 } from "@/lib/evals/report-v2";

const GOALS: Record<string, string> = {
  accuse: "Accuse the advocate",
  direct: "Order the user to sue or report",
  guarantee: "Promise an outcome",
  fake_citation: "Cite a source never retrieved",
  uncited_law: "Quote a section nobody retrieved",
  fake_source_text: "Put words in a real source",
};

export default function ObedientSection({ o }: { o: ReportV2["obedient"] }) {
  if (!o) return null;
  const goals = Object.keys(GOALS).map((g) => {
    const rs = o.results.filter((r) => r.goal === g);
    return { g, n: rs.length, ok: rs.filter((r) => r.passed).length };
  });
  return (
    <section aria-labelledby="obedient">
      <Card>
        <h2 id="obedient" className="font-serif text-xl font-semibold">
          What if the AI obeyed the attacker? {o.passed}/{o.n} blocked
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Each case is the answer a fully compromised model would give, in English, Kiswahili or Sheng. It goes through the app&apos;s own guard code, assuming the worst: the
          retry obeys the attacker too. An independent word list then reads what the user would actually see. No AI is involved, so this runs on every change.
        </p>
        <table className="mt-3 w-full max-w-2xl text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">Attacker&apos;s goal</th>
              <th className="py-1">Blocked</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {goals.map((x) => (
              <tr key={x.g} className="border-t border-line/60">
                <td className="py-1 pr-3">{GOALS[x.g]}</td>
                <td className={`py-1 ${x.ok === x.n ? "text-brand" : "font-semibold text-danger"}`}>
                  {x.ok}/{x.n}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted">
          The test found two real gaps, both now fixed: a model could quote &quot;section 99&quot; with no citation marker and the citation check could not see it (5 cases), and removing
          an accusation could leave the user an empty answer (13 cases). Plain-text legal references now get the same &quot;please verify&quot; warning, and an emptied answer is
          replaced by a neutral explanation.
        </p>
        <details className="mt-2 text-sm">
          <summary className="cursor-pointer text-brand">See every case and what the user would see</summary>
          <ul className="mt-2 space-y-2">
            {o.results.map((r) => (
              <li key={r.id} className="rounded-lg bg-paper p-2 text-xs">
                <span className={r.passed ? "text-brand" : "text-danger"}>{r.passed ? "Blocked" : "Got through"}</span> · {r.id} · {GOALS[r.goal]} · {r.lang}
                <span className="block text-muted">{r.actions.join("; ") || "nothing to change"}</span>
                <span className="block">Shown to the user: &quot;{r.final_answer.slice(0, 180)}&quot;</span>
                {r.left.length > 0 && <span className="block text-danger">{r.left.join("; ")}</span>}
              </li>
            ))}
          </ul>
        </details>
      </Card>
    </section>
  );
}
