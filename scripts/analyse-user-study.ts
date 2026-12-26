// User study: SUS score, task success and time, from research/user-study/results.csv
// (protocol: docs/USER_STUDY.md). Writes evals/user-study.json, shown on /research.
import { readFileSync, writeFileSync } from "fs";
import { parseCsv } from "../lib/csv";
import { susScore } from "../lib/evals/fieldstats";
import { wilson } from "../lib/evals/stats";

const TASKS: Record<string, string> = {
  t1: "File a complaint (complainant)",
  t2: "Check the complaint's receipt (complainant)",
  t3: "Triage a new complaint (officer)",
  t4: "Ask the complainant for missing information (officer)",
  t5: "Answer the request and see the status change (complainant)",
};
const rows = parseCsv(readFileSync("research/user-study/results.csv", "utf8")).filter((r) => r.participant);
if (!rows.length) {
  console.error("research/user-study/results.csv has no participants yet.");
  process.exit(1);
}
const median = (xs: number[]) => {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s.length % 2 ? s[(s.length - 1) / 2] : (s[s.length / 2 - 1] + s[s.length / 2]) / 2;
};
const sus = rows
  .map((r) => {
    const a = Array.from({ length: 10 }, (_, i) => Number(r[`sus${i + 1}`]));
    return a.every((x) => x >= 1 && x <= 5) ? susScore(a) : null;
  })
  .filter((x): x is number => x !== null);
const mean = sus.reduce((a, b) => a + b, 0) / (sus.length || 1);
const sd = Math.sqrt(sus.reduce((a, b) => a + (b - mean) ** 2, 0) / Math.max(1, sus.length - 1));
const tasks = Object.entries(TASKS).map(([k, label]) => {
  const done = rows.filter((r) => r[`${k}_success`]);
  const ok = done.filter((r) => /^(yes|y|1|success)$/i.test(r[`${k}_success`])).length;
  const partly = done.filter((r) => /^partly|partial$/i.test(r[`${k}_success`])).length;
  const secs = done.map((r) => Number(r[`${k}_seconds`])).filter((x) => x > 0);
  return { task: k, label, attempted: done.length, succeeded: ok, partly, interval: wilson(ok, done.length), median_seconds: median(secs) };
});
const manual = rows.map((r) => Number(r.manual_triage_seconds)).filter((x) => x > 0);
const withHl = rows.map((r) => Number(r.t3_seconds)).filter((x) => x > 0);
const out = {
  status: "complete",
  ran_at: new Date().toISOString(),
  participants: rows.length,
  by_role: rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.role || "unknown"]: (a[r.role || "unknown"] ?? 0) + 1 }), {}),
  sus: sus.length ? { n: sus.length, mean, sd, ci95: sus.length > 1 ? [mean - (1.96 * sd) / Math.sqrt(sus.length), mean + (1.96 * sd) / Math.sqrt(sus.length)] : null } : null,
  tasks,
  triage_minutes: { manual: median(manual) == null ? null : median(manual)! / 60, with_hakilens: median(withHl) == null ? null : median(withHl)! / 60 },
  comments: rows.map((r) => r.comments).filter(Boolean),
};
writeFileSync("evals/user-study.json", JSON.stringify(out, null, 2) + "\n");
console.log(`User study: ${rows.length} participants. SUS ${sus.length ? mean.toFixed(1) : "n/a"}. Wrote evals/user-study.json`);
if (out.triage_minutes.manual && out.triage_minutes.with_hakilens)
  console.log(`Triage time: ${out.triage_minutes.manual.toFixed(1)} min by hand vs ${out.triage_minutes.with_hakilens.toFixed(1)} min with HakiLens. Put these into DEFAULT_IMPACT in lib/impact.ts.`);
