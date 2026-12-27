// The officer's tools and the supervisor's agent, scored. Data: evals/staff-tools.json, written by
// npm run evals:staff (no AI) and npm run evals:staff-ai (the AI half). First scores on unseen
// wordings are kept beside today's, because the rules were improved after seeing the misses.
import raw from "@/evals/staff-tools.json";
import { Card } from "@/components/ui";
import { formatRate, type Rate } from "@/lib/evals/stats";

type Counts = { planted: number; caught: number; clean: number; falseAlarms: number };
type Field = { field: string; right: number; wrong: number; blank: number };
type Bin = { from: number; to: number; n: number; said: number | null; happened: number | null };
type Cal = { offices: number; cases: number; workFactor: number; brier: number; baseline: number; skill: number; bins: Bin[] };
type Pictures = { papers: number; values: number; wrongOneReading: number; filledByBoth: number; wrongTwoReadings: number; forOfficer: number };
type Split = { dev: Rate; holdout: Rate };
type AiResults = { ran_at: string; model: string; questions: Split; rules: Split; letters: Split; replies: { dev: Rate & { kappa: number | null }; holdout: Rate & { kappa: number | null } }; answersByAi: number; answersCorrected: number; asked: number; typed: Pictures; pictures: Pictures };
export type StaffTools = {
  ran_at: string;
  report: {
    letters: { rounds: (Counts & { date: string })[]; now: Counts };
    replies: { claims: number; right: number; ci: { low: number; high: number } | null; kappa: number | null; majority: number; missedSilence: number; silent: number };
    papers: { clean: { papers: number; fields: Field[] }; worn: { papers: number; fields: Field[] } };
    planner: { offices: number; cases: number; placeable: number; placed: Rate; rulesBroken: number; firstFree: Rate; leastLoaded: Rate };
    forecast: Cal[];
    agent: { first: { questions: { n: number; tool: number; args: number }; rules: { n: number; right: number } }; now: { questions: number; right: number; answersWithUnsupportedFacts: number; rules: number; rulesRight: number } };
  };
  ai: AiResults | null;
};
export const staffTools = raw as unknown as StaffTools;

const pc = (x: number | null) => (x == null ? "–" : `${Math.round(x * 100)}%`);
const H3 = ({ children }: { children: React.ReactNode }) => <h3 className="text-base font-semibold">{children}</h3>;

/** What the forecast said against what happened. On the line = honest chances. */
export function Reliability({ data }: { data: Cal[] }) {
  const W = 340;
  const L = 44;
  const T = 28;
  const S = 260;
  const x = (v: number) => L + v * S;
  const y = (v: number) => T + (1 - v) * S;
  const ticks = [0, 0.25, 0.5, 0.75, 1];
  return (
    <figure className="max-w-sm">
      <svg viewBox={`0 0 ${W} ${T + S + 44}`} className="w-full" role="img" aria-label="Forecast chance of being late against how often cases were late. The numbers are in the table below.">
        {ticks.map((t) => (
          <g key={t} className="text-muted" fill="currentColor" fontSize="11">
            <line x1={L} x2={L + S} y1={y(t)} y2={y(t)} stroke="var(--color-line)" />
            <text x={L - 8} y={y(t) + 4} textAnchor="end">
              {pc(t)}
            </text>
            <text x={x(t)} y={T + S + 18} textAnchor="middle">
              {pc(t)}
            </text>
          </g>
        ))}
        <line x1={x(0)} y1={y(0)} x2={x(1)} y2={y(1)} stroke="var(--color-muted)" strokeDasharray="4 4" />
        <text x={L + S / 2} y={T + S + 38} textAnchor="middle" fontSize="11" fill="var(--color-muted)">
          Chance the forecast gave
        </text>
        <text x="4" y="12" fontSize="11" fill="var(--color-muted)">
          Share that were late
        </text>
        {data.map((c, i) => {
          const color = i === 0 ? "var(--color-series-1)" : "var(--color-series-2)";
          const pts = c.bins.filter((b) => b.said != null && b.happened != null);
          return (
            <g key={c.workFactor}>
              <polyline points={pts.map((b) => `${x(b.said!)},${y(b.happened!)}`).join(" ")} fill="none" stroke={color} strokeWidth="2" />
              {pts.map((b) => (
                <g key={b.from}>
                  <title>{`Forecast ${pc(b.said)}, late ${pc(b.happened)} (${b.n} cases)`}</title>
                  <circle cx={x(b.said!)} cy={y(b.happened!)} r="13" fill="transparent" />
                  {i === 0 ? (
                    <circle cx={x(b.said!)} cy={y(b.happened!)} r="5" fill={color} stroke="var(--color-card)" strokeWidth="2" />
                  ) : (
                    <rect x={x(b.said!) - 5} y={y(b.happened!) - 5} width="10" height="10" fill={color} stroke="var(--color-card)" strokeWidth="2" />
                  )}
                </g>
              ))}
            </g>
          );
        })}
      </svg>
      <figcaption className="mt-1 space-y-1 text-xs">
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 rounded-full bg-series-1" aria-hidden /> Work takes as long as assumed
        </span>
        <span className="flex items-center gap-2">
          <span className="h-2.5 w-2.5 bg-series-2" aria-hidden /> Work takes 40% longer than assumed
        </span>
        <span className="block text-muted">Dashed line: the chance given equals the share that were late. Simulated offices.</span>
      </figcaption>
    </figure>
  );
}

export default function StaffToolsSection() {
  const { report: r, ai } = staffTools;
  const [normal, slow] = r.forecast;
  const [one, two] = r.letters.rounds;
  const amount = (f: Field[]) => f.find((x) => x.field === "amount")!;
  const names: Record<string, string> = { doc_type: "Kind of paper", amount: "Amount", date: "Date", payer: "Paid by", payee: "Paid to", ref: "Reference" };
  return (
    <section aria-labelledby="staff-tools">
      <Card>
        <h2 id="staff-tools" className="font-serif text-xl font-semibold">
          The officer&apos;s tools and the supervisor&apos;s agent
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          The parts below need no AI, so anyone can repeat them: <code>npm run evals:staff</code>. All the letters, papers, replies and offices are made up for testing.
        </p>

        <div className="mt-5 grid gap-x-10 gap-y-7 md:grid-cols-2">
          <div className="space-y-2 text-sm">
            <H3>Letter checker</H3>
            <p>Letters with one planted mistake each (a wrong amount, an invented date, a verdict of guilt), plus letters that are fine.</p>
            <table className="w-full">
              <thead className="text-left text-xs text-muted">
                <tr>
                  <th className="py-1 pr-3">Test</th>
                  <th className="pr-3">Mistakes caught</th>
                  <th>Good letters flagged</th>
                </tr>
              </thead>
              <tbody className="tabular">
                {[
                  ["First try on unseen letters", one],
                  ["Second unseen set, after fixes", two],
                  ["All letters today", r.letters.now],
                ].map(([label, c]) => {
                  const x = c as Counts;
                  return (
                    <tr key={label as string} className="border-t border-line/60">
                      <td className="py-1.5 pr-3">{label as string}</td>
                      <td className="pr-3">
                        {x.caught}/{x.planted}
                      </td>
                      <td>
                        {x.falseAlarms}/{x.clean}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <p className="text-muted">The first two rows are the fair ones. Today&apos;s row includes letters the rules were fixed on.</p>
          </div>

          <div className="space-y-2 text-sm">
            <H3>Sharing out cases</H3>
            <p>
              {r.planner.offices} made-up offices, {r.planner.cases.toLocaleString()} cases. The planner placed {r.planner.placed.k.toLocaleString()} of the {r.planner.placeable.toLocaleString()} cases that
              could be placed and broke {r.planner.rulesBroken} rules (conflict of interest, leave, language, seniority, workload limit).
            </p>
            <ul className="list-disc space-y-1 pl-5">
              <li>Giving each case to the first officer breaks a rule for {formatRate(r.planner.firstFree)} of cases.</li>
              <li>Giving it to the least busy officer breaks one for {formatRate(r.planner.leastLoaded)}.</li>
            </ul>
            <p className="text-muted">On small offices the plan is compared with every possible plan, and none is better.</p>
          </div>

          <div className="space-y-2 text-sm">
            <H3>Late-case forecast</H3>
            <Reliability data={r.forecast} />
            <p>
              When its assumptions hold, the forecast beats always saying the average (Brier score {normal.brier} against {normal.baseline}; lower is better). When work takes 40% longer than assumed it still
              ranks cases usefully ({slow.brier} against {slow.baseline}) but says too few will be late.
            </p>
            <details>
              <summary className="cursor-pointer text-brand underline">The numbers</summary>
              <table className="mt-2 w-full">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3">Chance given</th>
                    <th className="pr-3">Cases</th>
                    <th className="pr-3">Late, as assumed</th>
                    <th>Late, 40% longer</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {normal.bins.map((b, i) => (
                    <tr key={b.from} className="border-t border-line/60">
                      <td className="py-1 pr-3">{pc(b.said)}</td>
                      <td className="pr-3">{b.n}</td>
                      <td className="pr-3">{pc(b.happened)}</td>
                      <td>{pc(slow.bins[i]?.happened ?? null)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </details>
          </div>

          <div className="space-y-6 text-sm">
            <div className="space-y-2">
              <H3>Supervisor&apos;s agent, with the AI switched off</H3>
              <p>
                On questions it had never seen, the backup rules picked the right tool with the right details for {r.agent.first.questions.args} of {r.agent.first.questions.n}, and read {r.agent.first.rules.right} of{" "}
                {r.agent.first.rules.n} office rules correctly.
              </p>
              <p className="text-muted">
                After fixing the misses: {r.agent.now.right}/{r.agent.now.questions} questions and {r.agent.now.rulesRight}/{r.agent.now.rules} rules. Answers with a number, case or name not found in the
                data: {r.agent.now.answersWithUnsupportedFacts}.
              </p>
            </div>
            <div className="space-y-2">
              <H3>Matching the advocate&apos;s reply to each point</H3>
              <p>
                By word rules alone: {r.replies.right}/{r.replies.claims} right on unseen replies (kappa {r.replies.kappa}); always guessing the commonest answer gets {r.replies.majority}. It missed{" "}
                {r.replies.missedSilence} of {r.replies.silent} points the advocate never answered, so the officer sees it marked as a rough guide.
              </p>
            </div>
            <div className="space-y-2">
              <H3>Reading typed receipts by rules</H3>
              <table className="w-full">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3">Right / wrong / left blank</th>
                    <th className="pr-3">Clean ({r.papers.clean.papers})</th>
                    <th>Damaged ({r.papers.worn.papers})</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {r.papers.clean.fields.map((f, i) => {
                    const w = r.papers.worn.fields[i];
                    return (
                      <tr key={f.field} className="border-t border-line/60">
                        <td className="py-1 pr-3">{names[f.field] ?? f.field}</td>
                        <td className="pr-3">
                          {f.right} / {f.wrong} / {f.blank}
                        </td>
                        <td>
                          {w.right} / {w.wrong} / {w.blank}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
              <p className="text-muted">
                On damaged papers the amount was wrong {amount(r.papers.worn.fields).wrong} times in {r.papers.worn.papers}. That is why one reading is never enough: a box is filled only when two readings agree, and an
                officer confirms it.
              </p>
            </div>
          </div>
        </div>

        <div className="mt-7 border-t border-line pt-4 text-sm">
          <H3>With the AI</H3>
          {!ai ? (
            <p className="mt-1 text-muted">Not measured yet: this fills in when the AI evaluation is run.</p>
          ) : (
            <ul className="mt-2 list-disc space-y-1 pl-5">
              {ai.questions.holdout.n > 0 && (
                <li>
                  Supervisor questions, unseen wording: {formatRate(ai.questions.holdout)} right tool and details. The checker made the AI rewrite, or replaced, {ai.answersCorrected} of {ai.asked} answers.
                </li>
              )}
              {ai.rules.holdout.n > 0 && <li>Office rules in plain words, unseen wording: {formatRate(ai.rules.holdout)}.</li>}
              {ai.replies.holdout.n > 0 && (
                <li>
                  Matching the advocate&apos;s reply, unseen replies: {formatRate(ai.replies.holdout)}
                  {ai.replies.holdout.kappa != null && `, kappa ${ai.replies.holdout.kappa.toFixed(2)}`}.
                </li>
              )}
              {ai.letters.holdout.n > 0 && <li>First-draft letters that pass the letter checker without changes: {formatRate(ai.letters.holdout)}.</li>}
              {ai.pictures.papers > 0 && (
                <li>
                  Receipt photos ({ai.pictures.papers}): one AI reading got {ai.pictures.wrongOneReading} of {ai.pictures.values} boxes wrong. With two readings that must agree, {ai.pictures.wrongTwoReadings} of the{" "}
                  {ai.pictures.filledByBoth} filled boxes were wrong and {ai.pictures.forOfficer} were left for the officer.
                </li>
              )}
              {ai.typed.papers > 0 && (
                <li>
                  Typed papers ({ai.typed.papers}): AI alone got {ai.typed.wrongOneReading} of {ai.typed.values} boxes wrong; where the AI and the rules agree, {ai.typed.wrongTwoReadings} of {ai.typed.filledByBoth}.
                </li>
              )}
            </ul>
          )}
        </div>
      </Card>
    </section>
  );
}
