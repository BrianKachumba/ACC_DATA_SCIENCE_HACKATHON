// Measures the officer tools and the supervisor's agent without any AI:  npm run evals:staff
// Writes evals/staff-tools.json, shown on /evals. With --check it fails if anything got worse than
// the committed numbers (used by CI). The AI parts are measured by npm run evals:staff-ai.
import { existsSync, readFileSync, writeFileSync } from "fs";
import { scoreLetters } from "../lib/evals/letters";
import { DEV_BANK, DEV_CASES, HOLDOUT_BANK, HOLDOUT_CASES, ROUND1_BANK, ROUND1_CASES, ROUND1_FIRST_SCORE, ROUND2_FIRST_SCORE } from "../lib/evals/letters-data";
import { scoreReplies, type ReplyCase } from "../lib/evals/replies";
import { buildPapers, ruleRead, scoreReader } from "../lib/evals/papers";
import { plannerBenchmark } from "../lib/evals/planner-bench";
import { forecastCheck } from "../lib/evals/forecast-check";
import { FIRST_SCORES, FIXTURE, routeFixture, scoreCalls, scoreRule, type Question, type RuleQuestion } from "../lib/evals/supervisor";
import { newContext, runTool } from "../lib/office/tools";
import { checkAnswer, describeAll } from "../lib/office/answer";

const load = <T,>(f: string): T => JSON.parse(readFileSync(`tests/ai-evals/${f}.json`, "utf8")) as T;
const OUT = "evals/staff-tools.json";
const r3 = (x: number | null) => (x === null ? null : Math.round(x * 1000) / 1000);

const letters = scoreLetters([...DEV_CASES, ...ROUND1_CASES, ...HOLDOUT_CASES], { dev: DEV_BANK, round1: ROUND1_BANK, holdout: HOLDOUT_BANK });
const planted = letters.filter((x) => x.plant);
const clean = letters.filter((x) => !x.plant);
const replies = scoreReplies(load<ReplyCase[]>("replies-holdout"));
const papers = (worn: boolean) => {
  const s = scoreReader(buildPapers("holdout").filter((c) => c.worn === worn), (c) => ruleRead(c.text));
  return { papers: s.n, fields: s.fields.map((f) => ({ field: f.field, right: f.right.k, wrong: f.wrong.k, blank: f.blank })) };
};
const qs = [...load<Question[]>("supervisor-dev"), ...load<Question[]>("supervisor-holdout")];
const answers = qs.map((x) => {
  const calls = routeFixture(x.q);
  const cx = newContext(FIXTURE());
  const steps = calls.map((c) => runTool(c.tool, c.args, cx));
  return { ok: scoreCalls(x, calls).args, problems: checkAnswer(describeAll(steps), x.q, steps, cx.state.staff, cx.state.today).length };
});
const rules = [...load<RuleQuestion[]>("office-rules-dev"), ...load<RuleQuestion[]>("office-rules-holdout")];
const cal = [forecastCheck(60, 1), forecastCheck(60, 1.4)].map((c) => ({ ...c, lateShare: r3(c.lateShare), brier: r3(c.brier), baseline: r3(c.baseline), skill: r3(c.skill), bins: c.bins.map((b) => ({ ...b, said: r3(b.said), happened: r3(b.happened) })) }));

const report = {
  letters: { rounds: [ROUND1_FIRST_SCORE, ROUND2_FIRST_SCORE], now: { planted: planted.length, caught: planted.filter((x) => x.caught).length, clean: clean.length, falseAlarms: clean.filter((x) => x.verdict !== "ok").length } },
  replies: { claims: replies.accuracy.n, right: replies.accuracy.k, ci: replies.accuracy.ci, kappa: r3(replies.kappa), majority: replies.majority.k, missedSilence: replies.missedSilence.k, silent: replies.missedSilence.n },
  papers: { clean: papers(false), worn: papers(true) },
  planner: plannerBenchmark(200),
  forecast: cal,
  agent: { first: FIRST_SCORES, now: { questions: qs.length, right: answers.filter((a) => a.ok).length, answersWithUnsupportedFacts: answers.filter((a) => a.problems > 0).length, rules: rules.length, rulesRight: rules.filter((x) => scoreRule(x)).length } },
};
export type StaffReport = typeof report;

if (process.argv.includes("--check")) {
  const old = JSON.parse(readFileSync(OUT, "utf8")) as { report: StaffReport };
  const a = JSON.stringify(old.report);
  const b = JSON.stringify(report);
  if (a !== b) {
    console.error("The staff-tool numbers changed. Run npm run evals:staff, look at the difference, and commit evals/staff-tools.json.");
    process.exit(1);
  }
  console.log("Staff-tool numbers match evals/staff-tools.json");
} else {
  const ai = existsSync(OUT) ? ((JSON.parse(readFileSync(OUT, "utf8")) as { ai?: unknown }).ai ?? null) : null;
  writeFileSync(OUT, JSON.stringify({ ran_at: new Date().toISOString(), report, ai }, null, 2) + "\n");
  const p = report.planner;
  console.log(`Letters: ${report.letters.now.caught}/${report.letters.now.planted} planted errors caught, ${report.letters.now.falseAlarms}/${report.letters.now.clean} false alarms (held-back first scores: ${report.letters.rounds.map((x) => `${x.caught}/${x.planted}, ${x.falseAlarms}/${x.clean}`).join("; ")})`);
  console.log(`Replies (held back): ${report.replies.right}/${report.replies.claims}, kappa ${report.replies.kappa}, always-guess-the-commonest ${report.replies.majority}`);
  console.log(`Planner: ${p.offices} offices, ${p.placed.k}/${p.placeable} placeable cases placed, ${p.rulesBroken} rules broken; first free breaks a rule in ${p.firstFree.k}/${p.firstFree.n}, least loaded in ${p.leastLoaded.k}/${p.leastLoaded.n}`);
  for (const c of cal) console.log(`Forecast (work x${c.workFactor}): Brier ${c.brier} vs ${c.baseline} baseline, skill ${c.skill}; ` + c.bins.map((b) => `${b.said === null ? "-" : Math.round(b.said * 100)}→${b.happened === null ? "-" : Math.round(b.happened * 100)}% (n ${b.n})`).join(", "));
  console.log(`Agent without AI: ${report.agent.now.right}/${report.agent.now.questions} questions, ${report.agent.now.answersWithUnsupportedFacts} answers with unsupported facts, rules ${report.agent.now.rulesRight}/${report.agent.now.rules}`);
}
