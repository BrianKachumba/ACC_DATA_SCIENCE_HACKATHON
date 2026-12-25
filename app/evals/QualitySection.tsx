// Do complaints reach the ACC complete? Raw emails and letters against the same complaints after
// HakiLens intake (lib/evals/quality.ts).
import { Card } from "@/components/ui";
import { CHECKLIST } from "@/lib/evals/quality";
import type { ReportV2 } from "@/lib/evals/report-v2";

export default function QualitySection({ q }: { q: ReportV2["intake_quality"] }) {
  if (!q || !q.rows.length) return null;
  const n = q.rows.length;
  const measured = q.rows.filter((r) => r.structured);
  const pct = (k: number, of: number) => (of ? `${Math.round((k / of) * 100)}%` : "—");
  const rawTotal = q.rows.reduce((a, r) => a + CHECKLIST.filter((i) => r.raw[i.key]).length, 0);
  const strTotal = measured.reduce((a, r) => a + CHECKLIST.filter((i) => r.structured![i.key]).length, 0);
  return (
    <section aria-labelledby="quality">
      <Card>
        <h2 id="quality" className="font-serif text-xl font-semibold">
          Do complaints reach the ACC complete?
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          The {n} test emails, letters and visit notes, checked for the six things an officer needs before acting. <strong>In the text</strong>: can the item be found at all.{" "}
          <strong>After intake</strong>: is it a filled field the officer can use (facts backed by a quote checked by code). HakiLens cannot add what the complainant never said; it makes what
          was said usable and lists what is missing, so the officer can ask for it in one message.
        </p>
        <table className="mt-3 w-full max-w-2xl text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">Item</th>
              <th className="py-1 pr-3">In the text</th>
              <th className="py-1">After intake</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {CHECKLIST.map((i) => {
              const raw = q.rows.filter((r) => r.raw[i.key]).length;
              const str = measured.filter((r) => r.structured![i.key]).length;
              return (
                <tr key={i.key} className="border-t border-line/60">
                  <td className="py-1 pr-3">{i.label}</td>
                  <td className="py-1 pr-3">
                    {raw}/{n}
                  </td>
                  <td className="py-1">{measured.length ? `${str}/${measured.length}` : "not run yet"}</td>
                </tr>
              );
            })}
            <tr className="border-t border-line font-medium">
              <td className="py-1 pr-3">All items</td>
              <td className="py-1 pr-3">{pct(rawTotal, n * CHECKLIST.length)}</td>
              <td className="py-1">{measured.length ? pct(strTotal, measured.length * CHECKLIST.length) : "—"}</td>
            </tr>
          </tbody>
        </table>
        <p className="mt-2 text-xs text-muted">
          The &quot;in the text&quot; column comes from keyword and pattern search, checked against the hand-written answers where they exist:{" "}
          {q.detector.map((d) => `${d.key} ${d.agree}/${d.n}`).join(", ")} agree. Some of the {n} are deliberately not complaints about an advocate (a magistrate, a question before hiring), so
          100% is not expected.
        </p>
      </Card>
    </section>
  );
}
