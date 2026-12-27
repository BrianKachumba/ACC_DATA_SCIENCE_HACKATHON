// Complaint category test on /evals: the AI against two non-AI baselines, with a confusion matrix.
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import mixRaw from "@/config/acc-complaint-mix.json";
import { aiVsBaseline, methodMetrics, mixShares, mixWeightedAccuracy, topConfusions, voteCalibration, type Method, type MethodMetrics, type TriageRow } from "@/lib/evals/triage";
import { VOTE_LEVEL_TEXT } from "@/lib/triage-vote";
import type { ReportV2 } from "@/lib/evals/report-v2";
import type { Rate } from "@/lib/evals/stats";
import { Card } from "@/components/ui";

const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const SHORT: Record<string, string> = {
  "Professional misconduct or negligence": "Misconduct",
  "Delay or failure to act": "Delay",
  "Fees or overcharging": "Fees",
  "Handling of client money": "Client money",
  "Failure to communicate": "Communication",
  "Conflict of interest": "Conflict",
  "Failure to release client file or documents": "File",
  Other: "Other",
};
const short = (c: string) => SHORT[c] ?? c;
const SHARES = mixShares(mixRaw.acc_labels);

function Acc({ r }: { r: Rate }) {
  if (!r.n) return <span className="text-muted">–</span>;
  return (
    <span className="tabular-nums" title={`${r.k}/${r.n}, 95% interval ${pct(r.ci?.low)} to ${pct(r.ci?.high)}`}>
      {pct(r.rate)} <span className="text-xs text-muted">({pct(r.ci?.low)}–{pct(r.ci?.high)})</span>
    </span>
  );
}

function MethodRow({ name, m, note }: { name: string; m: MethodMetrics; note?: string }) {
  return (
    <tr className="border-t border-line">
      <td className="py-1.5 pr-3">{name}</td>
      <td className="py-1.5 pr-3">{m.n ? <Acc r={m.accuracy} /> : <span className="text-muted">{note ?? "Not run yet"}</span>}</td>
      <td className="py-1.5 pr-3 tabular-nums">{m.n ? pct(m.macro_f1) : "–"}</td>
      <td className="py-1.5 pr-3 tabular-nums">{m.n ? pct(mixWeightedAccuracy(m, SHARES).accuracy) : "–"}</td>
      <td className="py-1.5 pr-3 tabular-nums">{m.n ? pct(m.by_lang.en.rate) : "–"}</td>
      <td className="py-1.5 pr-3 tabular-nums">{m.n ? pct(m.by_lang.sw.rate) : "–"}</td>
      <td className="py-1.5 tabular-nums">{m.n ? pct(m.by_lang.sheng.rate) : "–"}</td>
    </tr>
  );
}

function Confusion({ m, labels, who }: { m: MethodMetrics; labels: string[]; who: string }) {
  return (
    <div className="overflow-x-auto">
      <table className="mt-2 text-xs">
        <caption className="mb-1 text-left text-muted">
          {who}: rows are the right category, columns what was picked. The diagonal is correct.
        </caption>
        <thead>
          <tr>
            <th className="p-1" />
            {labels.map((l) => (
              <th key={l} className="p-1 font-normal text-muted" scope="col">
                {short(l)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {labels.map((g) => (
            <tr key={g}>
              <th scope="row" className="whitespace-nowrap p-1 text-left font-normal text-muted">
                {short(g)}
              </th>
              {labels.map((p) => {
                const n = m.confusion[g]?.[p] ?? 0;
                return (
                  <td key={p} className={`p-1 text-center tabular-nums ${n === 0 ? "text-muted/40" : p === g ? "font-semibold text-brand" : "font-semibold text-danger"}`}>
                    {n}
                  </td>
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

/** Consensus voting: how often the AI was right at each level of agreement between its runs. */
function Calibration({ rows, votes }: { rows: TriageRow[]; votes: ReportV2["triage_votes"] }) {
  const cal = voteCalibration(rows);
  if (!cal) {
    return (
      <p className="text-sm text-muted">
        Not run yet. Triage now asks the AI {votes?.runs ?? 3} times and takes the majority; the share of runs that agree is the confidence an officer sees. Run{" "}
        <code className="rounded bg-paper px-1">npm run evals -- --phases triage --split holdout</code> to measure whether that confidence holds up.
      </p>
    );
  }
  return (
    <>
      <div className="overflow-x-auto">
      <table className="mt-1 w-full text-sm">
        <thead className="text-left text-xs text-muted">
          <tr>
            <th className="py-1 pr-3">Confidence shown to the officer</th>
            <th className="py-1 pr-3">Share of complaints</th>
            <th className="py-1">Right category (95% interval)</th>
          </tr>
        </thead>
        <tbody>
          {cal.levels.map((l) => (
            <tr key={l.level} className="border-t border-line">
              <td className="py-1.5 pr-3 capitalize">
                {l.level} <span className="text-xs normal-case text-muted">({VOTE_LEVEL_TEXT[l.level].toLowerCase()})</span>
              </td>
              <td className="py-1.5 pr-3 tabular-nums">
                {pct(l.share)} <span className="text-xs text-muted">({l.n})</span>
              </td>
              <td className="py-1.5">{l.n ? <Acc r={l.accuracy} /> : <span className="text-muted">–</span>}</td>
            </tr>
          ))}
        </tbody>
      </table>
      </div>
      <p className="mt-2 text-sm">
        {cal.ordered === null
          ? "Every complaint landed on the same level, so this run cannot show whether the levels separate right from wrong answers."
          : cal.ordered
            ? "Higher confidence went with more right answers, so the label means something an officer can use."
            : "Higher confidence did not always go with more right answers on this test set, so treat the label with care."}{" "}
        Taking the majority of {cal.runs} runs was right {pct(cal.majority.rate)} of the time, against {pct(cal.first_run.rate)} for the first run alone. Calibration error{" "}
        {cal.ece == null ? "–" : cal.ece.toFixed(2)} (0 means the share of runs that agreed matched how often they were right).
      </p>
      <p className="text-xs text-muted">
        By agreement: {cal.by_agree.map((g) => `${g.agree} of ${g.answered} runs agreed, right ${g.accuracy.k}/${g.n}`).join("; ")}. Runs at temperature {votes?.temperature ?? "–"}, so they can
        differ; runs that failed are not counted as disagreement.
      </p>
    </>
  );
}

export default function TriageSection({
  rows,
  model,
  agreement,
  votes,
  embedding,
  tfidf,
}: {
  rows: TriageRow[];
  model: string | null | undefined;
  agreement: { n: number; agreement: number; kappa: number; labelled_by: string | null; changed: number } | null | undefined;
  votes?: ReportV2["triage_votes"];
  embedding?: ReportV2["triage_embedding"];
  tfidf?: ReportV2["triage_tfidf"];
}) {
  if (!rows.length) return null;
  const labels = [...COMPLAINT_CATEGORIES];
  const groups = [
    { key: "written", title: "Written test complaints, held back", rows: rows.filter((r) => r.source === "synthetic" && r.split === "holdout") },
    { key: "real", title: "Real complaints, from published court decisions and news reports", rows: rows.filter((r) => r.source !== "synthetic") },
  ].filter((g) => g.rows.length);
  const main = groups[0];
  const real = groups.find((g) => g.key === "real");
  const m = (method: Method, rs = main.rows) => methodMetrics(rs, method, labels);
  const ai = m("ai");
  const vs = aiVsBaseline(main.rows);
  const shown = ai.n ? ai : m("nb");
  const worst = topConfusions(shown, 3);
  const langs = { en: main.rows.filter((r) => r.lang === "en").length, sw: main.rows.filter((r) => r.lang === "sw").length, sheng: main.rows.filter((r) => r.lang === "sheng").length };

  return (
    <section aria-labelledby="triage">
      <Card>
        <h2 id="triage" className="font-serif text-xl font-semibold">
          Does the AI put a complaint in the right category?
        </h2>
        <p className="mt-1 text-sm text-muted">
          Triage suggests one of the ACC&apos;s {labels.length} categories for every complaint, and an officer confirms it. This compares the AI with three methods that send nothing to an AI provider: a
          word-count classifier (naive Bayes) trained on the {rows.filter((r) => r.split === "dev" && r.source === "synthetic").length} practice complaints, an embedding classifier trained on the same
          complaints, and always picking the most common category. The AI gets the complaint&apos;s facts only, not the category the complainant chose.
        </p>
        <p className="mt-1 text-sm text-muted">
          The embedding baseline turns each complaint into 384 numbers with a multilingual sentence model ({embedding?.model ?? "multilingual-e5-small"}) that runs on the team&apos;s own
          computer, then a logistic regression trained on the practice complaints picks the category{embedding ? ` (${embedding.trained_on} complaints, regularisation ${embedding.lambda} chosen by 5-fold cross-validation on them)` : ""}. No complaint text goes to an AI provider, so it is the
          strongest method here that could run fully inside the ACC.
        </p>
        <p className="mt-1 text-sm text-muted">
          The TF-IDF model weighs each word and word pair by how rare it is across complaints{tfidf ? ` (${tfidf.features} terms from ${tfidf.trained_on} practice complaints, regularisation ${tfidf.lambda} by 5-fold cross-validation)` : ""}. It needs no
          download and no AI provider, so the app uses it as the fallback when the free AI quota runs out, labelled as such for the officer.
        </p>

        {groups.map((g) => (
          <div key={g.key} className="mt-4">
            <h3 className="text-sm font-semibold">
              {g.title} <span className="font-normal text-muted">({g.rows.length} complaints)</span>
            </h3>
            <div className="overflow-x-auto">
            <table className="mt-1 w-full text-sm">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1 pr-3">Method</th>
                  <th className="py-1 pr-3">Right category (95% interval)</th>
                  <th className="py-1 pr-3">Macro F1</th>
                  <th className="py-1 pr-3">At the ACC&apos;s mix</th>
                  <th className="py-1 pr-3">English</th>
                  <th className="py-1 pr-3">Kiswahili</th>
                  <th className="py-1">Sheng</th>
                </tr>
              </thead>
              <tbody>
                <MethodRow name={`AI triage${model ? ` (${model})` : ""}${votes && votes.runs > 1 ? `, majority of ${votes.runs} runs` : ""}`} m={m("ai", g.rows)} />
                <MethodRow name="Embeddings + logistic regression" m={m("emb", g.rows)} note="Not run yet (npm run evals:embed)" />
                <MethodRow name="TF-IDF + logistic regression" m={m("tfidf", g.rows)} note="Not run yet (npm run evals:offline)" />
                <MethodRow name="Word-count classifier" m={m("nb", g.rows)} />
                <MethodRow name="Always the most common" m={m("majority", g.rows)} />
              </tbody>
            </table>
            </div>
          </div>
        ))}

        <div className="mt-3 space-y-1 text-sm">
          <p className="text-xs text-muted">
            &ldquo;At the ACC&apos;s mix&rdquo; weights each category by its share of the {mixRaw.acc_labels.reduce((a, c) => a + c.count, 0)} complaints the ACC classified from{" "}
            {mixRaw.period} ({mixRaw.source}): {pct(SHARES["Handling of client money"])} were about client money. So always answering &ldquo;client money&rdquo; would be right{" "}
            {pct(SHARES["Handling of client money"])} of the time on real intake, which is why macro F1 and the rare categories matter more than the headline rate. The mapping from the
            ACC&apos;s labels to these categories is ours.
          </p>
          {real && (
            <p>
              The word-count classifier gets {pct(m("nb").accuracy.rate)} of the written complaints right but {pct(m("nb", real.rows).accuracy.rate)} of the real ones: the words it
              learns from test complaints do not carry over well to how real complaints are told.
              {m("ai", real.rows).n > 0 && ` The AI gets ${pct(m("ai").accuracy.rate)} and ${pct(m("ai", real.rows).accuracy.rate)}.`}
            </p>
          )}
          <p className="text-xs text-muted">
            The real complaints are retold in the first person, without names, from the facts each source reports; all are in English, because published decisions are.
            {" "}They are scored but never used to train either classifier.
          </p>
          <p className="text-xs text-muted">
            Language split of the held-back complaints: {langs.en} English, {langs.sw} Kiswahili, {langs.sheng} Sheng or mixed. Macro F1 weighs every category equally, so a method
            cannot score well by always picking the common ones.
          </p>
          {ai.n ? (
            <p>
              On the same {vs.n} complaints, the AI was right where the word-count classifier was wrong {vs.b} times, and the reverse {vs.c} times (exact McNemar test, p ={" "}
              {vs.p < 0.001 ? "< 0.001" : vs.p.toFixed(3)}
              {vs.p < 0.05 ? ", so the difference is unlikely to be chance" : ", so this test set cannot tell them apart"}).
            </p>
          ) : (
            <p className="text-muted">
              The AI has not been run on these complaints yet. Run <code className="rounded bg-paper px-1">npm run evals -- --phases triage --split holdout</code>.
            </p>
          )}
          {worst.length > 0 && (
            <p>
              Most common mix-ups{ai.n ? "" : " for the word-count classifier"}: {worst.map((w) => `${short(w.gold)} read as ${short(w.predicted)} (${w.n})`).join(", ")}.
            </p>
          )}
          <p className="text-xs text-muted">
            {agreement
              ? `A person on the team (${agreement.labelled_by ?? "unnamed"}) chose a category for ${agreement.n} complaints without seeing the test set's label: they agreed ${pct(agreement.agreement)} of the time (Cohen's kappa ${agreement.kappa.toFixed(2)}), and their category is used where they differed (${agreement.changed} changed).`
              : "The categories were written with the test set and have not yet been checked by a person on the team (npm run evals:triage-labels)."}
          </p>
        </div>

        <div className="mt-4">
          <h3 className="text-sm font-semibold">
            Can an officer trust the confidence label? <span className="font-normal text-muted">(held-back and real complaints together)</span>
          </h3>
          <Calibration rows={[...main.rows, ...(real?.rows ?? [])]} votes={votes} />
        </div>

        {groups.some((g) => g.key === "real") && (
          <details className="mt-3 text-xs">
            <summary className="cursor-pointer text-muted">Where the real complaints come from</summary>
            <ul className="mt-1 list-disc space-y-0.5 pl-5">
              {rows
                .filter((r) => r.source !== "synthetic" && r.citation)
                .map((r) => (
                  <li key={r.id}>
                    {r.url ? (
                      <a href={r.url} className="text-brand underline" rel="noopener noreferrer" target="_blank">
                        {r.citation}
                      </a>
                    ) : (
                      r.citation
                    )}{" "}
                    <span className="text-muted">({short(r.gold)})</span>
                  </li>
                ))}
            </ul>
          </details>
        )}

        <Confusion m={shown} labels={labels} who={ai.n ? "AI triage, held-back complaints" : "Word-count classifier, held-back complaints"} />
      </Card>
    </section>
  );
}
