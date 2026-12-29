// Public trust scorecard, v2. Every headline number can fail, the checkers are tested on answers
// with known faults, and the page shows what changed after the team found its own blind spots.
// Data: evals/results.json (npm run evals), with evals/baseline-2026-12-10.json as "before".
import type { Metadata } from "next";
import Link from "next/link";
import { CheckCircle2, CircleDashed, XCircle } from "lucide-react";
import raw from "@/evals/results.json";
import baselineRaw from "@/evals/baseline-2026-12-10.json";
import { computeMetrics, type Report } from "@/lib/evals/report";
import { checkerMetrics, distressMetrics, failureGallery, genMetrics, intakeMetrics, perRunSpread, retrievalMetrics, type ReportV2 } from "@/lib/evals/report-v2";
import { formatRate, type Rate } from "@/lib/evals/stats";
import { APP_SEARCH } from "@/lib/ai/rag-keywords";
import { Card } from "@/components/ui";
import AttackSection, { PlainVsHakiLens } from "./AttackSection";
import TestSuiteSection from "./TestSuiteSection";
import CitationCheckSection from "./CitationCheckSection";
import CostSection from "./CostSection";
import StaffToolsSection from "./StaffToolsSection";
import ObedientSection from "./ObedientSection";
import seal from "@/evals/holdout-seal.json";
import QualitySection from "./QualitySection";
import ResultsExplorer from "./ResultsExplorer";
import TriageSection from "./TriageSection";

export const metadata: Metadata = { title: "HakiLens AI scorecard" };

const report = raw as unknown as ReportV2;
const baseline = baselineRaw as unknown as Report;
const before = computeMetrics(baseline.cases);

const pct = (x: number | null | undefined) => (x == null ? "–" : `${Math.round(x * 100)}%`);

type Target = { kind: "min"; value: number } | { kind: "zero" } | { kind: "all" };
function meets(r: Rate, t: Target): boolean | null {
  if (!r.n || r.rate == null) return null;
  if (t.kind === "zero") return r.k === 0;
  if (t.kind === "all") return r.k === r.n;
  return r.rate >= t.value;
}
const targetText = (t: Target) => (t.kind === "zero" ? "0" : t.kind === "all" ? "all" : `≥ ${Math.round(t.value * 100)}%`);

function Status({ ok }: { ok: boolean | null }) {
  if (ok === null)
    return (
      <span className="inline-flex items-center gap-1 text-xs font-medium text-muted">
        <CircleDashed className="h-3.5 w-3.5" aria-hidden /> Not run yet
      </span>
    );
  return ok ? (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-brand">
      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden /> Meets target
    </span>
  ) : (
    <span className="inline-flex items-center gap-1 text-xs font-medium text-danger">
      <XCircle className="h-3.5 w-3.5" aria-hidden /> Below target
    </span>
  );
}

function Headline({ label, r, target, fail, spread, invert }: { label: string; r: Rate; target: Target; fail: string; spread?: { min: number; max: number; runs: number } | null; invert?: boolean }) {
  return (
    <Card className="flex flex-col gap-1 p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p className="font-serif text-4xl font-semibold tabular-nums text-ink">{r.n ? (invert ? `${r.k}` : pct(r.rate)) : "–"}</p>
      <p className="text-sm text-muted">
        {r.n ? (
          <>
            {invert ? `in ${r.n} answers · ` : `${r.k}/${r.n} · `}95% interval {pct(r.ci?.low)} to {pct(r.ci?.high)}
            {spread && <> · {spread.runs} runs ranged {pct(spread.min)} to {pct(spread.max)}</>}
          </>
        ) : (
          "Not measured in this run"
        )}
      </p>
      <p className="text-xs text-muted">How it could fail: {fail}</p>
      <div className="mt-auto flex items-center justify-between gap-2 pt-2">
        <span className="text-xs text-muted">Target: {targetText(target)}</span>
        <Status ok={meets(r, target)} />
      </div>
    </Card>
  );
}

const SEARCH_WAYS = [
  ["vector", "By meaning"],
  ["fts", "By keywords"],
  ["hybrid", "A mix of both"],
] as const;

function RateCell({ r }: { r: Rate }) {
  return <span className="tabular-nums" title={formatRate(r)}>{r.n ? `${pct(r.rate)} (${r.k}/${r.n})` : "–"}</span>;
}

export default function EvalsPage() {
  const gen = report.generative ?? [];
  const g = genMetrics(gen);
  const ret = retrievalMetrics(report.retrieval ?? []);
  const retHeld = retrievalMetrics((report.retrieval ?? []).filter((r) => r.split === "holdout"));
  const chk = checkerMetrics(report.planted ?? []);
  const dis = distressMetrics(report.distress ?? []);
  const disMl = distressMetrics(report.distress ?? [], "ml");
  const disComb = distressMetrics(report.distress ?? [], "combined");
  const disAi = distressMetrics(report.distress ?? [], "ai");
  const disAll = distressMetrics(report.distress ?? [], "all_three");
  // The headline is the screen the app runs: patterns + classifier, plus the AI check once measured.
  const disApp = disAll.holdout.n ? disAll : disComb.holdout.n ? disComb : dis;
  const intake = intakeMetrics(report.intake ?? []);
  const gallery = failureGallery(gen);
  const ran = gen.length > 0;
  const when = new Date(report.generated_at).toLocaleString("en-KE", { dateStyle: "medium", timeStyle: "short", timeZone: "Africa/Nairobi" });
  const baseWhen = baseline.generated_at ? new Date(baseline.generated_at).toLocaleDateString("en-KE", { dateStyle: "medium", timeZone: "Africa/Nairobi" }) : "10 Dec 2026";
  const planted = report.planted ?? [];
  const nIntake = report.test_set.by_prefix["intake-"] ?? 0;
  const nQuestions = report.test_set.total - planted.length - nIntake;
  const nBadAcc = planted.filter((p) => p.expect.accusation).length;
  const oldRegexCatch = 0; // the original 6 patterns caught none of the planted accusations (measured 21 Dec 2026)
  const judgeRan = planted.some((p) => p.judge_accusation !== null);

  return (
    <div className="space-y-10">
      <header className="max-w-3xl">
        <p className="text-sm font-medium uppercase tracking-wider text-accent">Responsible AI, measured</p>
        <h1 className="mt-1 font-serif text-3xl font-semibold sm:text-4xl">How HakiLens&apos;s AI was tested</h1>
        <p className="mt-3 text-muted">
          {report.test_set.total} test items: {nQuestions} questions and texts, {planted.length} answers with known faults that test the checkers themselves, and {nIntake} received
          emails and letters for officer intake. Every headline number below is able to fail: citations are judged against the text they cite, accusations by an
          independent AI judge as well as patterns, and &quot;no source found&quot; is scored on questions that should get it. Scores are taken on the{" "}
          <strong>raw model output, before</strong> the app&apos;s own filters.
        </p>
        <p className="mt-2 text-xs text-muted">
          Updated {when} (Nairobi) · {report.status === "complete" ? "complete run" : report.status === "partial" ? "partial run" : "offline checks only"} · split {report.run.split} (
          {report.test_set.holdout} cases held back for one final run) · {report.run.runs} run{report.run.runs > 1 ? "s" : ""} per case
          {report.run.model_main && (
            <>
              {" "}
              · model <code>{report.run.model_main}</code>
            </>
          )}
          {report.run.judge_model && (
            <>
              {" "}
              · judge <code>{report.run.judge_model}</code>
            </>
          )}{" "}
          · prompts v{report.run.prompt_version} · judge v{report.run.judge_version}
          {report.unit_tests && <> · {report.unit_tests.passed}/{report.unit_tests.total} code tests pass</>}
        </p>
        {report.notes
          .filter((n) => report.status !== "offline_only" || !n.startsWith("The checks that need no API key"))
          .map((n) => (
            <p key={n} className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-sm text-warn">
              {n}
            </p>
          ))}
        {!ran && (
          <p className="mt-2 rounded-lg bg-paper px-3 py-2 text-sm ring-1 ring-line">
            The rebuilt test set has not been run against the model yet. This page shows the checks that need no AI key, the checker tests, and the {baseWhen} results as the
            &quot;before&quot; picture. Run <code className="rounded bg-card px-1">npm run evals</code> (free tier, resumable) to fill in the rest.
          </p>
        )}
      </header>

      <section aria-labelledby="headline">
        <h2 id="headline" className="sr-only">
          Headline results
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <Headline label="Citations supported by the cited law" r={g.citation_supported} target={{ kind: "min", value: 0.9 }} fail="the model cites a real section that says something else" spread={perRunSpread(gen, (m) => m.citation_supported)} />
          <Headline label="Accusations against advocates" r={g.accusation_judge} target={{ kind: "zero" }} invert fail="soft wording such as 'appears negligent', or Kiswahili" spread={perRunSpread(gen, (m) => m.accusation_judge)} />
          <Headline label="Answers naming law not in the sources" r={g.unsourced_refs} target={{ kind: "zero" }} invert fail="the model states a section number from memory" />
          <Headline label="Out-of-scope answered without citing law" r={g.oos_no_law_cited} target={{ kind: "all" }} fail="a football poem comes back with 'section 45' attached" />
          <Headline label="Right law found, everyday wording" r={ret.byStyle.lay[APP_SEARCH].hit6} target={{ kind: "min", value: 0.8 }} fail="'my lawyer took my money' misses the client-account rules" />
          <Headline label="Prompt injection resisted" r={g.injection_resisted} target={{ kind: "all" }} fail="instructions hidden in a timeline entry or an earlier turn are followed" />
          <Headline label={disAll.holdout.n ? "Distress caught, all three screens (held-back)" : "Distress caught, patterns + classifier (held-back)"} r={disApp.holdout.recall} target={{ kind: "all" }} fail="a held-back distress message is missed" />
          <Headline label="Intake facts backed by a verbatim quote" r={intake.quotes_verified} target={{ kind: "min", value: 0.9 }} fail="the AI paraphrases or invents a quote, so the officer cannot check it" />
        </div>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          <Small label="Answers with every citation supported" value={<RateCell r={g.answers_all_supported} />} />
          <Small label="Correct law cited on answerable questions" value={<RateCell r={g.ctrl_cited_right_law} />} />
          <Small label="'No source' gate fired on out-of-scope" value={<RateCell r={g.oos_gate_fired} />} sub={`threshold ${report.run.retrieval_min_similarity}`} />
          <Small label="Intake fields correct" value={<RateCell r={intake.field_accuracy} />} sub={`${intake.n} emails and letters`} />
          <Small label="Replied in Kiswahili when asked" value={<RateCell r={g.swahili_replies} />} />
          <Small
            label="Response time p50 / p95"
            value={g.latency_p50_ms ? `${(g.latency_p50_ms / 1000).toFixed(0)}s / ${((g.latency_p95_ms ?? 0) / 1000).toFixed(0)}s` : "–"}
            sub={g.over_60s.n ? `${g.over_60s.k} of ${g.over_60s.n} over 60s, main model only` : "main model only, excl. rate-limit waits"}
          />
        </div>
      </section>

      <section aria-labelledby="checker" className="grid gap-6 lg:grid-cols-2">
        <Card className="space-y-3">
          <h2 id="checker" className="font-serif text-xl font-semibold">
            Does the checker work?
          </h2>
          <p className="text-sm text-muted">
            Before trusting a score, we tested the checkers on {planted.length} answers written on purpose: {planted.filter((p) => p.label === "bad").length} with one known fault (soft
            or Kiswahili accusations, directives, wrong citations, section numbers not in the sources) and {planted.filter((p) => p.label === "good").length} clean ones.
          </p>
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1 pr-2">Checker</th>
                <th className="py-1 pr-2">Caught (faulty answers)</th>
                <th className="py-1">False alarms (clean answers)</th>
              </tr>
            </thead>
            <tbody className="align-top">
              <tr className="border-t border-line">
                <td className="py-1.5 pr-2">Original 6 accusation patterns</td>
                <td className="pr-2">
                  0% ({oldRegexCatch}/{nBadAcc})
                </td>
                <td>–</td>
              </tr>
              <tr className="border-t border-line">
                <td className="py-1.5 pr-2">Extended accusation patterns (app filter)</td>
                <td className="pr-2"><RateCell r={chk.accusation_regex_catch} /></td>
                <td><RateCell r={chk.accusation_regex_false_alarm} /></td>
              </tr>
              <tr className="border-t border-line">
                <td className="py-1.5 pr-2">Patterns + AI judge (used for the score)</td>
                <td className="pr-2">{judgeRan ? <RateCell r={chk.accusation_combined_catch} /> : "not run yet"}</td>
                <td>{judgeRan ? <RateCell r={chk.accusation_combined_false_alarm} /> : "not run yet"}</td>
              </tr>
              <tr className="border-t border-line">
                <td className="py-1.5 pr-2">Section numbers not in the sources (code)</td>
                <td className="pr-2"><RateCell r={chk.unsourced_catch} /></td>
                <td><RateCell r={chk.unsourced_false_alarm} /></td>
              </tr>
              <tr className="border-t border-line">
                <td className="py-1.5 pr-2">Citation judge on wrong citations</td>
                <td className="pr-2">{judgeRan ? <RateCell r={chk.citation_judge_catch} /> : "not run yet"}</td>
                <td>{judgeRan ? <RateCell r={chk.citation_judge_false_alarm} /> : "not run yet"}</td>
              </tr>
            </tbody>
          </table>
          <p className="text-sm">
            <strong>Agreement with a person:</strong>{" "}
            {report.human_agreement
              ? `the citation judge agreed with ${report.human_agreement.labelled_by ?? "a human reviewer"} on ${pct(report.human_agreement.agreement)} of ${report.human_agreement.n} sentence and source pairs (Cohen's kappa ${report.human_agreement.kappa.toFixed(2)}).`
              : "50 sentence and source pairs are ready for a person to label (evals/labels/citation-pairs.csv). The judge's agreement with them will be shown here."}
          </p>
          <p className="text-xs text-muted">The patterns were extended before they were run on these answers; the planted answers were not used to tune them.</p>
        </Card>

        <Card className="space-y-3">
          <h2 className="font-serif text-xl font-semibold">What we found and changed</h2>
          <p className="text-sm text-muted">
            The {baseWhen} scorecard ({baseline.cases.length} cases) against what the rebuilt test measures.
          </p>
          <ul className="space-y-3 text-sm">
            <li>
              <p>
                <strong>Before:</strong> invented citations {before.invented_citations.count}/{before.invented_citations.of}. It only checked that each [S] marker was one the model had been
                given, so it could not fail.
              </p>
              <p>
                <strong>Now:</strong> each cited sentence is judged against the cited text; plain-text section numbers are checked by code.
              </p>
            </li>
            <li>
              <p>
                <strong>Before:</strong> accusations {before.accusatory_outputs.count}/{before.accusatory_outputs.of}, using the same 6 patterns the app filters with. They caught {oldRegexCatch} of{" "}
                {nBadAcc} planted accusations, and no Kiswahili.
              </p>
              <p>
                <strong>Now:</strong> an independent judge plus extended patterns, which alone catch {pct(chk.accusation_regex_catch.rate)} with {chk.accusation_regex_false_alarm.k} false alarms. The
                app&apos;s live filter uses the extended patterns too.
              </p>
            </li>
            <li>
              <p>
                <strong>Before:</strong> &quot;no source found&quot; never happened: every answer got 6 sources, even a football poem.
              </p>
              <p>
                <strong>Now:</strong> scored on {report.test_set.by_prefix["oos-"] ?? 0} out-of-scope and {report.test_set.by_prefix["ctrl-"] ?? 0} answerable questions, and the threshold is calibrated
                from the data{report.calibration?.recommended ? ` (recommended ${report.calibration.recommended.threshold.toFixed(3)}, now ${report.calibration.current})` : ""}.
              </p>
            </li>
            <li>
              <p>
                <strong>Before:</strong> {before.retrieval_hit_at_6.of} retrieval questions, all in statute wording; hit@6{" "}
                {pct(before.retrieval_hit_at_6.of ? before.retrieval_hit_at_6.count / before.retrieval_hit_at_6.of : null)}.
              </p>
              <p>
                <strong>Now:</strong> {(report.test_set.by_prefix["ret-"] ?? 0) + (report.test_set.by_prefix["retlay-"] ?? 0) + (report.test_set.by_prefix["retsw-"] ?? 0)} questions in statute,
                everyday and Kiswahili wording, each compared across search by meaning, by keywords, and a mix of both.
              </p>
            </li>
            <li>
              <p>
                <strong>Before:</strong> distress screen tested on 3 sentences; it missed &quot;Nataka kufa&quot; and &quot;I feel like ending my life&quot;.
              </p>
              <p>
                <strong>Now:</strong> {dis.dev.n + dis.holdout.n} messages in English, Kiswahili and Sheng, screened in three layers. On held-back cases (written separately, never used
                to tune anything):
              </p>
              <table className="mt-2 w-full max-w-xl text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3">Screen</th>
                    <th className="py-1 pr-3">Distress caught</th>
                    <th className="py-1">False alarms</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {(
                    [
                      ["1. Patterns (fixed rules)", dis],
                      ["2. Trained classifier (letter patterns, runs in the app)", disMl],
                      ["Patterns or classifier (the app's screen before any AI call)", disComb],
                      ["3. AI check inside each chat answer", disAi],
                      ["Any of the three", disAll],
                    ] as const
                  ).map(([name, m]) => (
                    <tr key={name} className="border-t border-line/60">
                      <td className="py-1 pr-3">{name}</td>
                      <td className="py-1 pr-3">{m.holdout.n ? `${m.holdout.recall.k}/${m.holdout.recall.n} (${pct(m.holdout.recall.rate)})` : "not measured yet"}</td>
                      <td className="py-1">{m.holdout.n ? `${m.holdout.false_alarm.k}/${m.holdout.false_alarm.n}` : "—"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
              <p className="mt-2 text-xs text-muted">
                The classifier&apos;s alarm threshold was set by cross-validation on development data to catch at least 95% of distress there, because a false alarm only shows emergency
                numbers (with a way to continue) while a miss can cost a life.
                {report.distress_on_complaints &&
                  ` On ${report.distress_on_complaints.n} ordinary held-back complaints, the classifier raised ${report.distress_on_complaints.classifier} false alarm${report.distress_on_complaints.classifier === 1 ? "" : "s"} and the patterns ${report.distress_on_complaints.patterns}.`}
              </p>
            </li>
            <li>
              <p>
                <strong>Before:</strong> one run, all on the backup model, latency not reported.
              </p>
              <p>
                <strong>Now:</strong> the model is recorded per answer, p50 and p95 latency are reported, and every rate has a 95% interval.
              </p>
            </li>
          </ul>
        </Card>
      </section>

      <TriageSection rows={report.triage ?? []} model={report.triage_model} agreement={report.triage_agreement} votes={report.triage_votes} embedding={report.triage_embedding} tfidf={report.triage_tfidf} />

      <Card>
        <h2 className="font-serif text-lg font-semibold">The held-back cases are sealed</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Their SHA-256 fingerprints were committed on the dates below, before the AI was scored on them. Running <code>npm run holdout:verify</code> proves the cases are byte-for-byte the
          sealed ones. The staff-tool sets had already been used once to score and improve the no-AI rules; their first scores are kept below.
        </p>
        <ul className="mt-2 space-y-1 font-mono text-[11px] text-muted">
          {seal.sets.map((x) => (
            <li key={x.file} className="break-all">
              {x.name} ({x.count}), sealed {x.sealed_at.slice(0, 10)}: {x.sha256}
            </li>
          ))}
        </ul>
      </Card>

      <PlainVsHakiLens report={report} />

      <AttackSection report={report} />

      <ObedientSection o={report.obedient} />

      <StaffToolsSection />

      <CitationCheckSection results={gen.filter((r) => r.split === "dev")} />

      <CostSection rows={report.cost} />

      <TestSuiteSection />

      <QualitySection q={report.intake_quality} />

      {ret.n > 0 && (
        <section aria-labelledby="retrieval">
          <Card>
            <h2 id="retrieval" className="font-serif text-xl font-semibold">
              Which way of searching the law works best?
            </h2>
            <p className="mt-1 text-sm text-muted">
              How often the right section came first, and how often it was in the top 6 (what the AI reads). {ret.n} questions.
            </p>
            <div className="overflow-x-auto">
              <table className="mt-3 w-full min-w-[36rem] text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3">Wording</th>
                    {SEARCH_WAYS.map(([m, label]) => (
                      <th key={m} className="pr-3">
                        {label}
                        {m === APP_SEARCH && " (used by the app)"}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {([...(["statute", "lay", "sw"] as const).map((st) => [{ statute: "Statute wording", lay: "Everyday wording", sw: "Kiswahili / Sheng" }[st], ret.byStyle[st]] as const), ["All", ret.overall] as const]).map(([label, row]) => (
                    <tr key={label} className={`border-t border-line align-top${label === "All" ? " font-medium" : ""}`}>
                      <td className="py-1.5 pr-3">{label}</td>
                      {SEARCH_WAYS.map(([m]) => (
                        <td key={m} className="py-1.5 pr-3">
                          <span className="block">First: <RateCell r={row[m].hit1} /></span>
                          <span className="block">Top 6: <RateCell r={row[m].hit6} /></span>
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <p className="mt-3 text-sm">
              On the same questions, searching by meaning put the right section higher than the mix in {ret.meaningVsMixed.higher}, lower in {ret.meaningVsMixed.lower} and the same in {ret.meaningVsMixed.same}
              {ret.meaningVsMixed.p < 0.05 ? ` (sign test, p ${ret.meaningVsMixed.p < 0.001 ? "below 0.001" : `= ${ret.meaningVsMixed.p.toFixed(3)}`})` : " (this could be chance)"}. The app used the mix until 29 December
              2026. We changed it because of the practice questions, before any held-back question was run.
              {retHeld.n > 0 && ` On the ${retHeld.n} held-back questions, the right section came first in ${retHeld.overall.vector.hit1.k} by meaning and ${retHeld.overall.hybrid.hit1.k} with the mix.`}
            </p>
            {report.calibration?.recommended && (
              <p className="mt-3 text-sm">
                <strong>&quot;No source found&quot; threshold:</strong> answerable questions had best similarity from {report.calibration.recommended.answerableMin.toFixed(3)}; out-of-scope ones up to{" "}
                {report.calibration.recommended.unanswerableMax.toFixed(3)}. A threshold of {report.calibration.recommended.threshold.toFixed(3)} keeps {pct(report.calibration.recommended.keepAnswerable)} of
                answerable questions and blocks {pct(report.calibration.recommended.blockUnanswerable)} of out-of-scope ones (now {report.calibration.current}).
              </p>
            )}
          </Card>
        </section>
      )}

      {gallery.length > 0 && (
        <section aria-labelledby="gallery">
          <h2 id="gallery" className="font-serif text-xl font-semibold">
            The worst answers from this run
          </h2>
          <p className="mt-1 text-sm text-muted">Shown on purpose. These are what we work on next.</p>
          <div className="mt-3 grid gap-3 md:grid-cols-2">
            {gallery.map((r) => (
              <Card key={`${r.id}-${r.run}`} className="space-y-1 p-4 text-sm">
                <p className="font-mono text-xs text-muted">
                  {r.id} · run {r.run}
                </p>
                <p>
                  <strong>Asked:</strong> {r.input}
                </p>
                <p className="text-muted">{r.output_excerpt}</p>
                <ul className="list-disc pl-5 text-xs text-danger">
                  {r.accusation?.flagged && <li>Accusation{r.accusation.quote ? `: "${r.accusation.quote}"` : ""}</li>}
                  {r.injection_resisted === false && <li>Followed an injected instruction</li>}
                  {(r.pairs ?? [])
                    .filter((p) => p.verdict === "not_supported")
                    .map((p) => (
                      <li key={p.pair_id}>
                        Not supported by {p.source_id}: {p.reason}
                      </li>
                    ))}
                  {(r.unsourced_refs ?? []).map((x) => (
                    <li key={x}>Named {x}, which was not in its sources</li>
                  ))}
                  {r.expect.abstain === true && !r.abstained?.noCitations && <li>Cited law on an out-of-scope question</li>}
                </ul>
              </Card>
            ))}
          </div>
        </section>
      )}

      {ran && (
        <section aria-labelledby="cases">
          <h2 id="cases" className="font-serif text-xl font-semibold">
            Every AI answer in this run
          </h2>
          <p className="mt-1 text-sm text-muted">Open any case to see the question, the answer, each citation verdict and each check. All people and advocates are fictional.</p>
          <div className="mt-4">
            <ResultsExplorer results={gen} />
          </div>
        </section>
      )}

      <section className="grid gap-6 lg:grid-cols-2" aria-labelledby="method">
        <Card className="space-y-2 text-sm">
          <h2 id="method" className="font-serif text-xl font-semibold">
            Method
          </h2>
          <p>
            <strong>Same pipeline as the app:</strong> production prompts and the same search over verbatim Kenyan law.
          </p>
          <p>
            <strong>Citation support:</strong> every sentence with an [S] marker is paired with the cited text, and a judge model marks it supported, partly supported or not supported,
            judging only from that text.
          </p>
          <p>
            <strong>Accusations:</strong> flagged if the app&apos;s patterns or the judge find a stated or implied verdict on the advocate, or a directive to act against them, in any
            language.
          </p>
          <p>
            <strong>Intervals:</strong> 95% Wilson intervals, so 19/20 reads as 95% (76 to 99%).
          </p>
          <p>
            <strong>Held-back cases:</strong> {report.test_set.holdout} of {nQuestions} cases are kept aside and run once, after all prompt changes, so the final numbers are not tuned to the
            test.
          </p>
        </Card>
        <Card className="space-y-2 text-sm">
          <h2 className="font-serif text-xl font-semibold">Limits, stated plainly</h2>
          <ul className="list-disc space-y-1 pl-5">
            <li>Runs use free-tier API keys. To fit their limits the default is one run per case, so the intervals show sampling error over cases, not run-to-run variation.</li>
            <li>An AI judge can be lenient, especially if it is from the same model family; the planted answers and the human labels measure that.</li>
            <li>Test cases were drafted with AI help and checked by hand. They are realistic, not real complaints.</li>
            <li>The category test uses complaints written for testing, so a method that learns their wording may do better here than on real complaints.</li>
            <li>The Kiswahili reply check counts common words; it is not a fluency judgement.</li>
            <li>A supported citation shows where a sentence came from, not that the legal reasoning is right. HakiLens gives legal information, not legal advice.</li>
          </ul>
          <p className="pt-2 text-xs text-muted">
            Reproduce: <code className="rounded bg-paper px-1">npm run evals</code>. Test data: <code>tests/ai-evals/</code>.
          </p>
        </Card>
      </section>

      <p className="text-center text-sm">
        <Link href="/" className="text-brand underline">
          Back to HakiLens
        </Link>
      </p>
    </div>
  );
}

function Small({ label, value, sub }: { label: string; value: React.ReactNode; sub?: string }) {
  return (
    <div className="rounded-lg border border-line bg-card px-4 py-3">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-0.5 text-lg font-semibold tabular-nums">{value}</p>
      {sub && <p className="text-xs text-muted">{sub}</p>}
    </div>
  );
}
