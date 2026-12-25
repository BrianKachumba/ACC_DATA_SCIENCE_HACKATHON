"use client";
// "What would triage change?" The supervisor sets the assumptions; the simulation (lib/sim/queue.ts)
// runs 100 times in the browser on the same random arrivals for both ways of working.
import { useMemo, useState } from "react";
import { Card } from "@/components/ui";
import { DEFAULT_PARAMS, replicate, type SimParams } from "@/lib/sim/queue";

type Stat = { mean: number; lo: number; hi: number };
const d1 = (x: number) => (Number.isFinite(x) ? x.toFixed(1) : "—");
const pc = (x: number) => (Number.isFinite(x) ? `${Math.round(x * 100)}%` : "—");

function Slider({ label, value, min, max, step, fmt, onChange, hint }: { label: string; value: number; min: number; max: number; step: number; fmt: (v: number) => string; onChange: (v: number) => void; hint?: string }) {
  const id = `sim-${label.replace(/\W+/g, "-")}`;
  return (
    <div>
      <label htmlFor={id} className="flex items-baseline justify-between gap-2 text-sm">
        <span>{label}</span>
        <span className="font-medium tabular">{fmt(value)}</span>
      </label>
      <input id={id} type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} className="mt-1 w-full accent-brand" />
      {hint && <p className="text-xs text-muted">{hint}</p>}
    </div>
  );
}

function Row({ label, fifo, triage, fmt, better }: { label: string; fifo: Stat; triage: Stat; fmt: (x: number) => string; better: "lower" | "none" }) {
  const improved = better === "lower" && triage.mean < fifo.mean - 1e-9;
  return (
    <tr className="border-t border-line/60">
      <td className="py-2 pr-3">{label}</td>
      <td className="py-2 pr-3 tabular">
        {fmt(fifo.mean)} <span className="text-xs text-muted">({fmt(fifo.lo)} to {fmt(fifo.hi)})</span>
      </td>
      <td className={`py-2 tabular ${improved ? "font-semibold text-brand" : ""}`}>
        {fmt(triage.mean)} <span className="text-xs font-normal text-muted">({fmt(triage.lo)} to {fmt(triage.hi)})</span>
      </td>
    </tr>
  );
}

export default function QueueSimulator() {
  const [p, setP] = useState<SimParams>(DEFAULT_PARAMS);
  const set = (k: keyof SimParams) => (v: number) => setP((x) => ({ ...x, [k]: v }));
  const r = useMemo(() => replicate(p, 100), [p]);
  const quarter = Math.round(p.arrivalsPerDay * 92);

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="font-serif text-lg font-semibold">What would triage change? A queue simulation</h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Complaints arrive at the ACC&apos;s published rate ({quarter} a quarter: 147 were classified from July to September 2026). Each needs officer time before its first action.
          The same arrivals are worked two ways: <strong>oldest first</strong>, or <strong>urgent first</strong> by triage, which can be wrong. Prioritising does not shorten the queue; it changes
          who waits. Change the assumptions to match the ACC: only the arrival rate is a published figure.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <Slider label="Complaints a quarter" value={quarter} min={60} max={400} step={1} fmt={(v) => String(v)} onChange={(v) => set("arrivalsPerDay")(v / 92)} hint="ACC, July to September 2026: 147" />
        <Slider label="Officers doing first reviews" value={p.officers} min={1} max={8} step={1} fmt={(v) => String(v)} onChange={set("officers")} />
        <Slider label="Review hours per officer per day" value={p.reviewHoursPerOfficerPerDay} min={0.5} max={6} step={0.5} fmt={(v) => `${v} h`} onChange={set("reviewHoursPerOfficerPerDay")} />
        <Slider label="Average hours to review one complaint" value={p.meanReviewHours} min={0.5} max={6} step={0.1} fmt={(v) => `${v.toFixed(1)} h`} onChange={set("meanReviewHours")} />
        <Slider label="Truly urgent complaints" value={p.urgentShare} min={0.05} max={0.6} step={0.05} fmt={pc} onChange={set("urgentShare")} />
        <Slider
          label="Triage flags urgent complaints correctly"
          value={p.sensitivity}
          min={0.3}
          max={1}
          step={0.05}
          fmt={pc}
          onChange={set("sensitivity")}
          hint="An assumption: compare with the triage results on the scorecard"
        />
      </div>

      <p className="text-sm">
        Officer workload: <strong className="tabular">{pc(r.utilisation.mean)}</strong> of review time is needed
        {r.utilisation.mean > 1 ? " (more work arrives than can be done, so the queue grows)" : r.utilisation.mean > 0.85 ? " (busy: queues build up)" : " (spare capacity: little queueing either way)"}.
      </p>

      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">Working days until first action (mean of {r.runs} runs, 95% range)</th>
              <th className="py-1 pr-3">Oldest first</th>
              <th className="py-1">Urgent first (triage)</th>
            </tr>
          </thead>
          <tbody>
            <Row label="Urgent complaints: average wait" fifo={r.fifo.urgentMeanWait} triage={r.triage.urgentMeanWait} fmt={d1} better="lower" />
            <Row label="Urgent complaints: 9 in 10 seen within" fifo={r.fifo.urgentP90Wait} triage={r.triage.urgentP90Wait} fmt={d1} better="lower" />
            <Row label="Urgent complaints overdue" fifo={r.fifo.urgentOverdueShare} triage={r.triage.urgentOverdueShare} fmt={pc} better="lower" />
            <Row label="Other complaints: average wait" fifo={r.fifo.otherMeanWait} triage={r.triage.otherMeanWait} fmt={d1} better="none" />
            <Row label="All complaints overdue" fifo={r.fifo.overdueShare} triage={r.triage.overdueShare} fmt={pc} better="none" />
          </tbody>
        </table>
      </div>
      <p className="text-sm">
        Urgent complaints reach an officer <strong className="tabular">{d1(r.urgentDaysSaved.mean)}</strong> working days sooner on average (95% range {d1(r.urgentDaysSaved.lo)} to {d1(r.urgentDaysSaved.hi)}),
        paid for by other complaints waiting {d1(r.triage.otherMeanWait.mean - r.fifo.otherMeanWait.mean)} days longer.
      </p>
      <details className="text-xs text-muted">
        <summary className="cursor-pointer">How the simulation works</summary>
        <p className="mt-2 max-w-3xl">
          Arrivals per working day are Poisson. Review time per complaint is exponential with the chosen mean. Each working day, officers spend their review hours on the waiting complaints in
          the chosen order; work on a complaint can span days. &quot;Overdue&quot; means a first action later than {p.dueWorkingDays} working days (about 30 calendar days, the placeholder due
          time in config/acc.json). Triage flags a non-urgent complaint as urgent {pc(1 - p.specificity)} of the time. Each of the {r.runs} runs simulates {p.days} working days and leaves out
          the first {p.warmupDays}; both ways of working see identical arrivals and review times in each run, so the difference between them is not noise from different arrivals. Code:
          lib/sim/queue.ts.
        </p>
      </details>
    </Card>
  );
}
