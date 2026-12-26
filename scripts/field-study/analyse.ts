// Field study, step 5: how HakiLens's offline triage model does on real disciplinary decisions it
// has never seen, and whether the mix of decided cases differs from the ACC's intake mix.
// Writes evals/field-study.json, shown on /research.
import { readFileSync, writeFileSync } from "fs";
import { parseCsv } from "../../lib/csv";
import { fallbackCategory } from "../../lib/triage-fallback";
import { COMPLAINT_CATEGORIES } from "../../lib/config/acc";
import { chiSquareGof, cohenKappa } from "../../lib/evals/fieldstats";
import { wilson } from "../../lib/evals/stats";
import { mixShares } from "../../lib/evals/triage";
import mix from "../../config/acc-complaint-mix.json";

const rows = parseCsv(readFileSync("research/field-study/labels.csv", "utf8")).filter((r) => r.human_category);
const cats = COMPLAINT_CATEGORIES as readonly string[];
const bad = rows.filter((r) => !cats.includes(r.human_category));
if (bad.length) {
  console.error(`These rows have a category that is not one of HakiLens's categories:\n${bad.map((r) => `  ${r.id}: "${r.human_category}"`).join("\n")}\nUse exactly one of:\n  ${cats.join("\n  ")}`);
  process.exit(1);
}
if (rows.length < 10) console.warn(`Only ${rows.length} labelled decisions: the intervals will be very wide. 40 or more is better.`);

const pred = rows.map((r) => ({ id: r.id, human: r.human_category, model: fallbackCategory(r.complaint_excerpt).category, outcome: r.outcome || null }));
const correct = pred.filter((p) => p.human === p.model).length;
const second = rows.filter((r) => r.second_labeller_category).map((r) => [r.human_category, r.second_labeller_category] as [string, string]);
const observed: Record<string, number> = {};
for (const p of pred) observed[p.human] = (observed[p.human] ?? 0) + 1;
const confusion: Record<string, Record<string, number>> = {};
for (const p of pred) if (p.human !== p.model) (confusion[p.human] ??= {})[p.model] = (confusion[p.human][p.model] ?? 0) + 1;
const outcomes: Record<string, number> = {};
for (const p of pred) if (p.outcome) outcomes[p.outcome] = (outcomes[p.outcome] ?? 0) + 1;

const shares = mixShares(mix.acc_labels.map((l) => ({ category: l.category, count: l.count })));
const out = {
  status: "complete",
  ran_at: new Date().toISOString(),
  n: rows.length,
  model: { correct, accuracy: correct / rows.length, interval: wilson(correct, rows.length), kappa: cohenKappa(pred.map((p) => [p.human, p.model])).kappa },
  majority_baseline: (() => {
    const top = Object.entries(observed).sort((a, b) => b[1] - a[1])[0];
    return { category: top[0], accuracy: top[1] / rows.length };
  })(),
  inter_labeller: second.length ? cohenKappa(second) : null,
  mix_vs_acc: chiSquareGof(observed, shares),
  observed,
  confusion,
  outcomes,
};
writeFileSync("evals/field-study.json", JSON.stringify(out, null, 2) + "\n");
console.log(
  `Field study: ${rows.length} decisions. Offline triage model ${correct}/${rows.length} (${Math.round(out.model.accuracy * 100)}%), kappa ${out.model.kappa?.toFixed(2)}; ` +
    `majority baseline ${Math.round(out.majority_baseline.accuracy * 100)}%. Mix vs ACC intake: chi-square ${out.mix_vs_acc.stat.toFixed(1)}, df ${out.mix_vs_acc.df}, p ${out.mix_vs_acc.p.toFixed(3)}.\nWrote evals/field-study.json`,
);
