// Emerging issues: complaints grouped by what they say (lib/themes.ts). Complaints received, not findings.
import Link from "next/link";
import { Card } from "@/components/ui";
import type { findThemes } from "@/lib/themes";

export default function EmergingIssues({ result }: { result: ReturnType<typeof findThemes> }) {
  const sep = result.silhouette == null ? null : result.silhouette < 0.1 ? "weakly" : result.silhouette < 0.25 ? "moderately" : "clearly";
  return (
    <Card className="space-y-3">
      <div>
        <h2 className="font-serif text-lg font-semibold">Emerging issues</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Complaints grouped by what they say, not by the category chosen for them, so a new kind of problem shows up before anyone adds a category for it. Each theme is named by the words
          that set its complaints apart. Grouped on {result.features === "embeddings" ? "the complaints' meaning (the stored embeddings)" : "their words (TF-IDF)"}, without AI and without
          sending anything out.
        </p>
      </div>
      {result.themes.length === 0 ? (
        <p className="text-sm text-muted">At least 8 filed complaints with a description are needed ({result.n} so far).</p>
      ) : (
        <>
          <p className="text-xs text-muted">
            {result.n} complaints in {result.k} themes. The themes are {sep} separated (silhouette {result.silhouette!.toFixed(2)} on a scale from -1 to 1), so read them as leads, not
            categories.
          </p>
          <div className="overflow-x-auto">
            <table className="w-full min-w-[640px] text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1 pr-3">Theme (distinctive words)</th>
                  <th className="py-1 pr-3 text-right">Complaints</th>
                  <th className="py-1 pr-3 text-right">Last 30 days</th>
                  <th className="py-1 pr-3 text-right">30 days before</th>
                  <th className="py-1 pr-3">Main categories</th>
                  <th className="py-1">Examples</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {result.themes.map((t) => (
                  <tr key={t.terms.join("|")} className="border-t border-line/60 align-top">
                    <td className="py-2 pr-3 font-medium">{t.terms.join(" · ")}</td>
                    <td className="py-2 pr-3 text-right">
                      {t.size} <span className="text-xs text-muted">({Math.round(t.share * 100)}%)</span>
                    </td>
                    <td className={`py-2 pr-3 text-right ${t.recent > t.previous && t.recent >= 3 ? "font-semibold text-warn" : ""}`}>{t.recent}</td>
                    <td className="py-2 pr-3 text-right">{t.previous}</td>
                    <td className="py-2 pr-3 text-xs">{t.categories.slice(0, 2).map((c) => `${c.name} (${c.count})`).join(", ")}</td>
                    <td className="py-2 text-xs">
                      {t.examples.map((e, i) => (
                        <span key={e.id}>
                          {i > 0 && ", "}
                          <Link href={`/acc/complaints/${e.id}`} className="text-brand underline">
                            {e.reference ?? "open"}
                          </Link>
                        </span>
                      ))}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-muted">A count in orange is growing: at least 3 in the last 30 days and more than in the 30 days before.</p>
        </>
      )}
    </Card>
  );
}
