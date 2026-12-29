// What the app's second reader is worth: citations as the AI wrote them, against what the user saw,
// and against the first practice answers, which had no check.
import { Card } from "@/components/ui";
import beforeRaw from "@/evals/before-citation-check.json";
import { genMetrics, type GenResult } from "@/lib/evals/report-v2";
import { formatRate, type Rate } from "@/lib/evals/stats";

const show = (r: Rate) => (r.n ? `${Math.round((r.k / r.n) * 100)}% (${r.k} of ${r.n})` : "–");

export default function CitationCheckSection({ results }: { results: GenResult[] }) {
  const before = beforeRaw.answers.map((r) => ({ ...r, run: 1, tags: [], expect: {}, schema_valid: true })) as unknown as GenResult[];
  const ids = new Set(before.map((r) => r.id));
  const now = results.filter((r) => r.prompt_version && r.run === 1);
  const same = genMetrics(now.filter((r) => ids.has(r.id)));
  const all = genMetrics(now);
  const b = genMetrics(before);
  const rows: [string, Rate][] = [["First version: no check", b.citation_supported]];
  if (same.citation_supported.n) {
    rows.push(["New prompt, as the AI wrote it", same.citation_written_supported], ["New prompt and citation check: what users see", same.citation_supported]);
  }
  return (
    <section aria-labelledby="citation-check">
      <Card>
        <h2 id="citation-check" className="font-serif text-xl font-semibold">
          A second reader for every citation
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          In our first {before.length} practice answers the AI often put a real section after an ordinary remark, such as &quot;this is a common approach&quot;. We changed the prompt, and a second AI call now compares every
          cited sentence with the law&apos;s text. Citations that do not hold are taken out before the user sees the answer.
        </p>
        <table className="mt-3 w-full max-w-2xl text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">Same {before.length} questions{same.answers > 0 && same.answers < before.length ? ` (${same.answers} asked again so far)` : ""}</th>
              <th>Citations the law fully backs</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(([label, r]) => (
              <tr key={label} className="border-t border-line">
                <td className="py-1.5 pr-3">{label}</td>
                <td className="tabular-nums" title={formatRate(r)}>{show(r)}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {all.citation_written_supported.n > 0 ? (
          <p className="mt-3 text-sm">
            On all {all.answers} answers so far, the check took out {show(all.citation_check_caught)} of the citations the judge calls wrong. It also took out {show(all.citation_check_lost)} of the right ones: that is its cost.
          </p>
        ) : (
          <p className="mt-3 text-sm text-muted">The new version has not been measured yet.</p>
        )}
        <p className="mt-2 text-sm text-muted">The judge is a different model from another company, so the check does not mark its own work.</p>
      </Card>
    </section>
  );
}
