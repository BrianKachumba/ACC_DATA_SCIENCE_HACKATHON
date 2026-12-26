"use client";
import { useState } from "react";
import { DEFAULT_IMPACT, estimateImpact, type ImpactInputs } from "@/lib/impact";

type Field = { key: keyof ImpactInputs; label: string; min: number; max: number; step: number; unit: string; pct?: boolean; source: string };
const FIELDS: Field[] = [
  { key: "complaintsPerQuarter", label: "Complaints a quarter", min: 50, max: 600, step: 1, unit: "", source: "Measured: ACC, July–September 2026" },
  { key: "minutesWithout", label: "Officer minutes per complaint, by hand", min: 5, max: 90, step: 1, unit: "min", source: "Assumption" },
  { key: "minutesWith", label: "Officer minutes per complaint, checking HakiLens's triage", min: 1, max: 60, step: 1, unit: "min", source: "Assumption" },
  { key: "incompleteShare", label: "Complaints that need a request for missing information", min: 0, max: 1, step: 0.05, unit: "%", pct: true, source: "Assumption" },
  { key: "incompleteReduction", label: "Of those, requests avoided by the checks at filing", min: 0, max: 1, step: 0.05, unit: "%", pct: true, source: "Assumption" },
  { key: "daysPerRequest", label: "Days one request adds to a complaint", min: 1, max: 60, step: 1, unit: "days", source: "Assumption" },
  { key: "minutesPerRequest", label: "Officer minutes per request", min: 1, max: 60, step: 1, unit: "min", source: "Assumption" },
];
const fmt = (n: number) => Math.round(n).toLocaleString();

export default function ImpactCalculator({ measured }: { measured?: { minutesWithout: number; minutesWith: number; n: number } | null }) {
  const start: ImpactInputs = measured ? { ...DEFAULT_IMPACT, minutesWithout: Math.round(measured.minutesWithout), minutesWith: Math.round(measured.minutesWith) } : DEFAULT_IMPACT;
  const [v, setV] = useState<ImpactInputs>(start);
  const source = (f: Field) => (measured && (f.key === "minutesWithout" || f.key === "minutesWith") ? `Measured: user study, median of ${measured.n} officers` : f.source);
  const r = estimateImpact(v);
  return (
    <div className="mt-3 grid gap-6 md:grid-cols-2">
      <div className="space-y-3">
        {FIELDS.map((f) => (
          <div key={f.key}>
            <label htmlFor={`imp-${f.key}`} className="flex justify-between gap-3 text-sm">
              <span>{f.label}</span>
              <span className="tabular font-semibold">{f.pct ? `${Math.round(v[f.key] * 100)}%` : `${v[f.key]}${f.unit ? ` ${f.unit}` : ""}`}</span>
            </label>
            <input id={`imp-${f.key}`} type="range" min={f.min} max={f.max} step={f.step} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: Number(e.target.value) })} className="w-full accent-[var(--color-brand)]" />
            <p className={`text-xs ${source(f).startsWith("Measured") ? "text-brand" : "text-muted"}`}>{source(f)}</p>
          </div>
        ))}
        <button type="button" onClick={() => setV(start)} className="text-sm underline">
          Reset
        </button>
      </div>
      <div className="space-y-3" aria-live="polite">
        <div className="rounded-xl bg-brand/5 p-4 ring-1 ring-brand/30">
          <p className="text-xs uppercase tracking-wide text-muted">Officer time saved a year</p>
          <p className="tabular font-serif text-4xl font-semibold">{fmt(r.hoursSaved)} hours</p>
          <p className="text-sm text-muted">about {fmt(r.workingDaysSaved)} working days of 8 hours</p>
        </div>
        <div className="rounded-xl p-4 ring-1 ring-line">
          <p className="text-xs uppercase tracking-wide text-muted">Waiting avoided by complainants a year</p>
          <p className="tabular font-serif text-3xl font-semibold">{fmt(r.waitingDaysAvoided)} days</p>
          <p className="text-sm text-muted">{fmt(r.requestsAvoided)} requests for missing information that never need to be sent</p>
        </div>
        <table className="w-full text-sm">
          <tbody className="tabular">
            <tr className="border-t border-line/60">
              <td className="py-1">Complaints a year</td>
              <td className="py-1 text-right">{fmt(r.complaintsPerYear)}</td>
            </tr>
            <tr className="border-t border-line/60">
              <td className="py-1">Hours saved on triage</td>
              <td className="py-1 text-right">{fmt(r.hoursSavedTriage)}</td>
            </tr>
            <tr className="border-t border-line/60">
              <td className="py-1">Hours saved on requests for information</td>
              <td className="py-1 text-right">{fmt(r.hoursSavedRequests)}</td>
            </tr>
          </tbody>
        </table>
        <p className="text-xs text-muted">
          Formula: complaints a year × (minutes by hand − minutes with HakiLens) + requests avoided × minutes per request. Only the volume is measured; the user study will replace
          the assumptions with timed figures. Not counted: the queue effect (section 4) and anything the ACC does with the time.
        </p>
      </div>
    </div>
  );
}
