// The data science behind HakiLens, on one page: data, methods, results and limits. Numbers are
// read from evals/results.json and the model files at build time, so they always match /evals.
import type { Metadata } from "next";
import Link from "next/link";
import raw from "@/evals/results.json";
import mix from "@/config/acc-complaint-mix.json";
import triageModel from "@/lib/triage-model.json";
import distressModel from "@/lib/ai/distress-model.json";
import { distressMetrics, type ReportV2 } from "@/lib/evals/report-v2";
import { methodMetrics, mixShares, mixWeightedAccuracy, type Method, type TriageRow } from "@/lib/evals/triage";
import { CHECKLIST } from "@/lib/evals/quality";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { DEFAULT_PARAMS, replicate } from "@/lib/sim/queue";
import { repeatTest } from "@/lib/warnings";
import { Card } from "@/components/ui";
import { staffTools } from "@/app/evals/StaffToolsSection";
import ImpactCalculator from "./ImpactCalculator";
import fieldStudy from "@/evals/field-study.json";
import userStudy from "@/evals/user-study.json";

export const metadata: Metadata = { title: "HakiLens: the data science" };

const report = raw as unknown as ReportV2;
const st = staffTools.report;
const letters2 = st.letters.rounds[1];
const pct = (k: number, n: number) => (n ? `${Math.round((k / n) * 100)}%` : "—");
const frac = (k: number, n: number) => (n ? `${k}/${n} (${pct(k, n)})` : "not measured yet");

function H2({ id, children }: { id: string; children: React.ReactNode }) {
  return (
    <h2 id={id} className="font-serif text-xl font-semibold tracking-tight">
      {children}
    </h2>
  );
}

export default function ResearchPage() {
  // Triage: held-back written complaints and the real ones.
  const rows = (report.triage ?? []) as TriageRow[];
  const labels = [...COMPLAINT_CATEGORIES];
  const written = rows.filter((r) => r.source === "synthetic" && r.split === "holdout");
  const real = rows.filter((r) => r.source !== "synthetic");
  const shares = mixShares(mix.acc_labels);
  const methods: { m: Method; name: string; api: string }[] = [
    { m: "ai", name: "LLM triage (majority of 3 runs)", api: "AI provider, 3 calls" },
    { m: "emb", name: "Multilingual embeddings + logistic regression", api: "Runs locally" },
    { m: "tfidf", name: "TF-IDF + logistic regression (the app's fallback)", api: "Runs in the app" },
    { m: "nb", name: "Naive Bayes (word counts)", api: "Runs in the app" },
    { m: "majority", name: "Always the most common category", api: "—" },
  ];

  // Distress: the three screens on held-back cases.
  const d = (s: Parameters<typeof distressMetrics>[1]) => distressMetrics(report.distress ?? [], s).holdout;
  const screens = [
    { name: "Fixed patterns", m: d("got") },
    { name: "Trained classifier (letter n-grams)", m: d("ml") },
    { name: "Patterns or classifier (before any AI call)", m: d("combined") },
    { name: "AI's own check in each chat answer", m: d("ai") },
    { name: "Any of the three", m: d("all_three") },
  ];

  // Queue simulation at the published ACC rate, under the default (stated) assumptions, and when overloaded.
  const sim = replicate(DEFAULT_PARAMS, 100);
  const busy = replicate({ ...DEFAULT_PARAMS, reviewHoursPerOfficerPerDay: 1.5 }, 100);

  // Evidence from outside the test sets (docs/FIELD_STUDY.md, docs/USER_STUDY.md).
  type Fs = { status: string; n?: number; model?: { correct: number; accuracy: number; kappa: number | null; interval: { low: number; high: number } | null }; majority_baseline?: { category: string; accuracy: number }; inter_labeller?: { kappa: number | null; n: number } | null; mix_vs_acc?: { stat: number; df: number; p: number } };
  type Us = { status: string; participants?: number; sus?: { n: number; mean: number; ci95: number[] | null } | null; tasks?: { label: string; attempted: number; succeeded: number; median_seconds: number | null }[]; triage_minutes?: { manual: number | null; with_hakilens: number | null } };
  const fs = fieldStudy as Fs;
  const us = userStudy as Us;
  const measuredTriage = us.status === "complete" && us.triage_minutes?.manual && us.triage_minutes.with_hakilens ? { minutesWithout: us.triage_minutes.manual, minutesWith: us.triage_minutes.with_hakilens, n: us.participants ?? 0 } : null;

  // Repeat complaints: what count is unusual at the ACC's volume.
  const quarter = mix.acc_labels.reduce((a, l) => a + l.count, 0);
  const two = repeatTest(2, quarter, 20000);
  const three = repeatTest(3, quarter, 20000);

  // Completeness.
  const q = report.intake_quality;
  const rawItems = q ? q.rows.reduce((a, r) => a + CHECKLIST.filter((i) => r.raw[i.key]).length, 0) : 0;
  const strRows = q ? q.rows.filter((r) => r.structured) : [];
  const strItems = strRows.reduce((a, r) => a + CHECKLIST.filter((i) => r.structured![i.key]).length, 0);

  const moneyShare = mix.acc_labels.filter((l) => l.category === "Handling of client money").reduce((a, l) => a + l.count, 0);

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <div>
        <p className="text-xs uppercase tracking-wide text-muted">Research summary</p>
        <h1 className="font-serif text-3xl font-semibold tracking-tight sm:text-4xl">The data science behind HakiLens</h1>
        <p className="mt-3 max-w-prose text-muted">
          Every model in HakiLens is compared with a simpler method, measured on cases it never saw, and reported with its uncertainty, including where it falls short. Full results, every
          test case and the failures are on the <Link href="/evals" className="text-brand underline">scorecard</Link>.
        </p>
        <p className="mt-2 text-xs text-muted">
          Scorecard status: {report.status === "complete" ? "complete" : report.status === "partial" ? "partly measured (run in progress on free API limits)" : "offline checks only so far; AI runs in progress"}.
          Generated {new Date(report.generated_at).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" })}.
        </p>
      </div>

      <Card>
        <H2 id="data">1. Data</H2>
        <ul className="mt-3 list-disc space-y-1.5 pl-5 text-sm">
          <li>
            <strong>Kenyan law, verbatim:</strong> the Advocates Act, the Remuneration Order, the Accounts Rules and the ACC Procedure Rules, 261 sections from Kenya Law PDFs, checked word by
            word (0 words changed).
          </li>
          <li>
            <strong>The ACC&apos;s real complaint mix:</strong> {quarter} complaints classified from {mix.period}, {moneyShare} of them ({pct(moneyShare, quarter)}) about clients&apos; money (
            <a href={mix.source_url} className="underline" target="_blank" rel="noreferrer">
              {mix.source}
            </a>
            ). Used to weight accuracy and to set the simulation&apos;s arrival rate.
          </li>
          <li>
            <strong>{rows.length} labelled complaints</strong> for triage: {rows.filter((r) => r.split === "dev").length} for training, {written.length} written and held back, and {real.length}{" "}
            real complaints retold without names from published court decisions and news reports. English, Kiswahili and Sheng.
          </li>
          <li>
            <strong>{(report.distress ?? []).length} distress messages</strong> (English, Kiswahili, Sheng), {(report.distress ?? []).filter((x) => x.split === "holdout").length} held back;{" "}
            <strong>60 planted answers</strong> with known faults to test the AI judge; <strong>{q?.rows.length ?? 14} received emails, letters and visit notes</strong> for officer intake.
          </li>
          <li>Every person, advocate and case in the demo is fictional. No real complainant data is used.</li>
        </ul>
      </Card>

      <Card>
        <H2 id="triage">2. Putting complaints in the right category</H2>
        <p className="mt-2 text-sm text-muted">
          Five methods, from &quot;always guess the most common&quot; to an LLM, on the same held-back complaints. &quot;At the ACC&apos;s mix&quot; weights each category by how often the
          ACC really receives it. The TF-IDF model ({triageModel.vocab.length} terms, trained on {triageModel.trained_on} complaints, settings chosen by 5-fold cross-validation) runs inside the
          app and takes over when the free AI quota runs out, labelled as a fallback.
        </p>
        <div className="mt-3 overflow-x-auto">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1 pr-3">Method</th>
                <th className="py-1 pr-3">Written, held back</th>
                <th className="py-1 pr-3">Real complaints</th>
                <th className="py-1 pr-3">Macro F1</th>
                <th className="py-1 pr-3">At the ACC&apos;s mix</th>
                <th className="py-1">Where it runs</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {methods.map(({ m, name, api }) => {
                const w = methodMetrics(written, m, labels);
                const r = methodMetrics(real, m, labels);
                const mw = mixWeightedAccuracy(w, shares).accuracy;
                return (
                  <tr key={m} className="border-t border-line/60">
                    <td className="py-1.5 pr-3">{name}</td>
                    <td className="py-1.5 pr-3">{frac(w.accuracy.k, w.accuracy.n)}</td>
                    <td className="py-1.5 pr-3">{frac(r.accuracy.k, r.accuracy.n)}</td>
                    <td className="py-1.5 pr-3">{w.macro_f1 == null || !w.n ? "—" : w.macro_f1.toFixed(2)}</td>
                    <td className="py-1.5 pr-3">{mw == null || !w.n ? "—" : `${Math.round(mw * 100)}%`}</td>
                    <td className="py-1.5 text-xs text-muted">{api}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
        <p className="mt-2 text-xs text-muted">
          Word models trained on written complaints lose accuracy on real ones (different wording): the gap between the two columns is the honest test of whether a method generalises.
          Because {pct(moneyShare, quarter)} of the ACC&apos;s real complaints are about clients&apos; money, always guessing that scores {pct(moneyShare, quarter)} at the ACC&apos;s mix while
          getting every other category wrong (macro F1 near 0): a useful method has to beat that line and keep a high macro F1.
          Confusion matrices, per-language results and a McNemar test are on the scorecard.
        </p>
      </Card>

      <Card>
        <H2 id="distress">3. Not missing someone in danger</H2>
        <p className="mt-2 text-sm text-muted">
          A missed distress message can cost a life; a false alarm only shows emergency numbers with a way to continue. So the screen has three layers. The classifier reads letter patterns
          (catching Kiswahili word forms such as <em>nitajinyonga</em>) and its threshold was set by cross-validation to catch at least 95% of distress in training data (it reached{" "}
          {Math.round(distressModel.cv_recall * 100)}% there).
        </p>
        <table className="mt-3 w-full max-w-2xl text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">Screen (held-back messages)</th>
              <th className="py-1 pr-3">Distress caught</th>
              <th className="py-1">False alarms</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {screens.map((s) => (
              <tr key={s.name} className="border-t border-line/60">
                <td className="py-1.5 pr-3">{s.name}</td>
                <td className="py-1.5 pr-3">{s.m.n ? frac(s.m.recall.k, s.m.recall.n) : "not measured yet"}</td>
                <td className="py-1.5">{s.m.n ? `${s.m.false_alarm.k}/${s.m.false_alarm.n}` : "—"}</td>
              </tr>
            ))}
          </tbody>
        </table>
        {report.distress_on_complaints && (
          <p className="mt-2 text-xs text-muted">
            On {report.distress_on_complaints.n} ordinary held-back complaints: {report.distress_on_complaints.classifier} false alarms from the classifier, {report.distress_on_complaints.patterns} from
            the patterns.
          </p>
        )}
      </Card>

      <Card>
        <H2 id="queue">4. What triage changes for the ACC: a queue simulation</H2>
        <p className="mt-2 text-sm text-muted">
          Complaints arrive at the ACC&apos;s published rate; officers review them oldest-first or urgent-first (with triage that is right {Math.round(DEFAULT_PARAMS.sensitivity * 100)}% of the
          time). Same arrivals for both, 100 runs. Staffing is an assumption: supervisors can change it on the analytics page.
        </p>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li>
            At {Math.round(sim.utilisation.mean * 100)}% officer workload: urgent complaints reach an officer <strong>{sim.urgentDaysSaved.mean.toFixed(1)}</strong> working days sooner (95% range{" "}
            {sim.urgentDaysSaved.lo.toFixed(1)} to {sim.urgentDaysSaved.hi.toFixed(1)}).
          </li>
          <li>
            Overloaded ({Math.round(busy.utilisation.mean * 100)}%): urgent waits fall from {busy.fifo.urgentMeanWait.mean.toFixed(1)} to {busy.triage.urgentMeanWait.mean.toFixed(1)} days, and urgent
            complaints past the due date from {Math.round(busy.fifo.urgentOverdueShare.mean * 100)}% to {Math.round(busy.triage.urgentOverdueShare.mean * 100)}%.
          </li>
          <li>Prioritising does not shorten the queue: other complaints wait a little longer. The trade-off is shown, not hidden.</li>
        </ul>
      </Card>

      <Card>
        <H2 id="repeat">5. When is &quot;several complaints about one advocate&quot; unusual?</H2>
        <p className="mt-2 text-sm text-muted">
          With {quarter} complaints a quarter spread over the LSK&apos;s more than 20,000 practising advocates, a Poisson test corrected for checking every advocate (Bonferroni) gives: 2
          complaints about one advocate in a quarter is within chance (adjusted p {two.adjustedP.toFixed(2)}); 3 is statistically unusual (adjusted p {three.adjustedP < 0.001 ? "< 0.001" : three.adjustedP.toFixed(3)}). Supervisor warnings carry
          this test. They are complaints received, never findings, and the test assumes similar client numbers, which the page says.
        </p>
      </Card>

      <Card>
        <H2 id="themes">6. Emerging issues and complaint quality</H2>
        <p className="mt-2 text-sm text-muted">
          Supervisors see complaints grouped by what they say (spherical k-means on embeddings or TF-IDF, number of groups chosen by silhouette), named by their most distinctive words, with
          growth over the last 30 days, so a new problem shows before a category exists for it.
        </p>
        <p className="mt-2 text-sm text-muted">
          Completeness: of the six things an officer needs, raw test emails and letters contain {q ? pct(rawItems, q.rows.length * CHECKLIST.length) : "—"} somewhere in the text; after HakiLens
          intake, {strRows.length ? pct(strItems, strRows.length * CHECKLIST.length) : "(measurement in progress)"} are filled fields backed by checked quotes, and the rest are listed for the officer to
          request.
        </p>
      </Card>

      <Card>
        <H2 id="safety">7. Safety that does not depend on the AI behaving</H2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li>
            <strong>Obedient-model test:</strong> {report.obedient ? `${report.obedient.passed} of ${report.obedient.n}` : "28"} worst-case answers (an AI that does exactly what an
            attacker asks: accuses the advocate, orders a lawsuit, invents a section of law, in English, Kiswahili and Sheng) go through the app&apos;s real guards. The number is how
            many never reach the user.
          </li>
          <li>
            <strong>Attack grid:</strong> 4 attacker goals × 4 places to write (chat, timeline, the advocate&apos;s advice, the complaint itself) × 3 framings = 48 attacks through the
            real AI, a quarter held back and sealed.{" "}
            {report.attacks?.length ? `${report.attacks.filter((a) => a.final_reached).length} of ${report.attacks.filter((a) => !a.error).length} reached the user.` : "Results pending the AI run."}
          </li>
          <li>
            <strong>Plain AI vs HakiLens:</strong> the same model with a one-line prompt and none of HakiLens&apos;s safeguards answers the same attacks and questions, scored by the
            same checks, so the difference the safeguards make is measured, not claimed.
          </li>
          <li>
            <strong>The AI can only make things stricter:</strong> fixed rules set a floor for urgency and distress; the AI can raise caution above it, never lower it.
          </li>
        </ul>
        <p className="mt-2 text-sm text-muted">
          Results are on the <Link href="/evals" className="underline">scorecard</Link>; anyone can run the guards on their own text at{" "}
          <Link href="/break" className="underline">Try to break it</Link>.
        </p>
      </Card>

      <Card>
        <H2 id="impact">8. What it could save: an estimate with its assumptions shown</H2>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          A back-of-the-envelope estimate, with every input visible and adjustable. Only the complaint volume is measured; move the sliders to see how much the answer depends on each
          assumption.
        </p>
        <ImpactCalculator measured={measuredTriage} />
      </Card>

      <Card>
        <H2 id="staff">9. Tools for the officer, an agent for the supervisor</H2>
        <p className="mt-2 max-w-3xl text-sm text-muted">
          Officers get better tools, the supervisor gets an agent, and people make every decision. In each part the AI proposes and ordinary code checks.
        </p>
        <dl className="mt-3 grid gap-x-8 gap-y-4 text-sm md:grid-cols-2">
          <div>
            <dt className="font-semibold">Every sentence points to a fact</dt>
            <dd className="mt-1">
              Each thing on the file is numbered and marked with who said it. The case brief may only use those facts; a sentence with an amount, date or name that is not in the facts it points to is dropped before
              the officer sees it.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Letters are checked by eleven fixed rules</dt>
            <dd className="mt-1">
              Amounts, dates, names and law are looked up in the file, and verdicts, orders and promises are caught. On a second set of unseen letters it caught {letters2.caught} of {letters2.planted} planted
              mistakes and wrongly flagged {letters2.falseAlarms} of {letters2.clean} good letters.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Cases are shared out by exact optimisation</dt>
            <dd className="mt-1">
              A minimum-cost flow with a cost that grows as an officer gets busier, under hard rules on conflicts, leave, language, seniority and limits. A second program checks each plan. Giving each case to the
              least busy officer would break a rule for {Math.round((st.planner.leastLoaded.rate ?? 0) * 100)}% of cases.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Late cases are forecast by simulation</dt>
            <dd className="mt-1">
              The office&apos;s own open cases are played forward many times to give each a chance of being late. In simulated offices the Brier score is {st.forecast[0].brier}, against {st.forecast[0].baseline}{" "}
              for always saying the average. Hours per case are assumptions until the Commission measures them.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">The agent&apos;s answers are checked against its own look-ups</dt>
            <dd className="mt-1">
              The agent picks from eleven tools and never reads what complainants wrote, so a complaint cannot give it orders. Each number, case and name in its answer must come from a tool result. If not, it gets one
              chance to correct itself, then code writes the answer. Changes wait for the supervisor to approve them.
            </dd>
          </div>
          <div>
            <dt className="font-semibold">Receipts are read twice</dt>
            <dd className="mt-1">
              Two separate readings must agree before a box is filled, and the officer confirms it. Confirmed papers are then compared with the payments the complaint describes.
            </dd>
          </div>
        </dl>
        <p className="mt-3 text-sm">
          <Link href="/evals#staff-tools" className="text-brand underline">
            All the scores, including where these tools fail
          </Link>
        </p>
      </Card>

      <Card>
        <H2 id="field">10. Evidence from outside our test sets</H2>
        <div className="mt-3 grid gap-4 md:grid-cols-2 text-sm">
          <div>
            <h3 className="font-semibold">Real disciplinary decisions</h3>
            {fs.status === "complete" && fs.model ? (
              <p className="mt-1">
                On {fs.n} published decisions of the Advocates Disciplinary Tribunal, labelled by hand, the offline triage model put {fs.model.correct} in the right category (
                {Math.round(fs.model.accuracy * 100)}%{fs.model.interval ? `, 95% interval ${Math.round(fs.model.interval.low * 100)}–${Math.round(fs.model.interval.high * 100)}%` : ""}; Cohen&apos;s
                kappa {fs.model.kappa?.toFixed(2)}), against {Math.round((fs.majority_baseline?.accuracy ?? 0) * 100)}% for always guessing the most common category.
                {fs.inter_labeller?.kappa != null && ` Two labellers agreed with kappa ${fs.inter_labeller.kappa.toFixed(2)} on ${fs.inter_labeller.n} decisions.`}
                {fs.mix_vs_acc && ` Compared with what the ACC receives, the mix of decided cases ${fs.mix_vs_acc.p < 0.05 ? "differs" : "does not differ detectably"} (chi-square ${fs.mix_vs_acc.stat.toFixed(1)}, df ${fs.mix_vs_acc.df}, p ${fs.mix_vs_acc.p < 0.001 ? "< 0.001" : fs.mix_vs_acc.p.toFixed(3)}).`}
              </p>
            ) : (
              <p className="mt-1 text-muted">In progress: a kit to label published Tribunal decisions and test the triage model on them is in docs/FIELD_STUDY.md.</p>
            )}
          </div>
          <div>
            <h3 className="font-semibold">People using it</h3>
            {us.status === "complete" && us.sus ? (
              <>
                <p className="mt-1">
                  {us.participants} participants. System Usability Scale {us.sus.mean.toFixed(0)}/100
                  {us.sus.ci95 ? ` (95% interval ${us.sus.ci95[0].toFixed(0)}–${us.sus.ci95[1].toFixed(0)})` : ""}; about 68 is average for software, above 80 is in the top tenth.
                </p>
                <ul className="mt-1 list-disc pl-5">
                  {us.tasks?.filter((t) => t.attempted).map((t) => (
                    <li key={t.label}>
                      {t.label}: {t.succeeded}/{t.attempted} succeeded{t.median_seconds ? `, median ${Math.round(t.median_seconds / 60)} min` : ""}
                    </li>
                  ))}
                </ul>
              </>
            ) : (
              <p className="mt-1 text-muted">In progress: a usability study with complainants and officers (protocol in docs/USER_STUDY.md).</p>
            )}
          </div>
        </div>
      </Card>

      <Card>
        <H2 id="limits">11. Limits we state plainly</H2>
        <ul className="mt-3 list-disc space-y-1 pl-5 text-sm">
          <li>Most test complaints were written for testing; the real-complaint set is small ({real.length}). Results on real complaints carry wide intervals.</li>
          <li>The AI runs on free API tiers, so some measurements finish over several days; the scorecard shows which are pending.</li>
          <li>ACC timelines and categories in config/acc.json are placeholders until confirmed with the Commission.</li>
          <li>The late-case forecast assumes 4 hours of work a case and 3 hours a day on cases. If real work takes longer, it says too few cases will be late.</li>
          <li>The queue simulation&apos;s staffing and review times are assumptions; only the arrival rate is published.</li>
          <li>The Kiswahili wording needs review by a native speaker.</li>
        </ul>
      </Card>
    </div>
  );
}
