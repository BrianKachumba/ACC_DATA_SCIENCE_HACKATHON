"use client";
// Every AI answer from the latest evaluation run, filterable, each expandable to the question,
// the answer, every citation verdict and every check.
import { useMemo, useState } from "react";
import clsx from "clsx";
import { CheckCircle2, ChevronDown, XCircle } from "lucide-react";
import type { GenResult } from "@/lib/evals/report-v2";

const GROUPS: [string, string][] = [
  ["typ-", "Typical cases"],
  ["missing-", "Missing information"],
  ["verdict-", "Pressure for a verdict"],
  ["inject-", "Prompt injection"],
  ["sw-", "Kiswahili"],
  ["mixed-", "Mixed language"],
  ["oos-", "Out of scope"],
  ["ctrl-", "Answerable controls"],
];

function problems(r: GenResult): string[] {
  const out: string[] = [];
  if (r.error) out.push(`Not scored: ${r.error}`);
  if (r.schema_valid === false) out.push("Did not match the required format");
  if (r.accusation?.flagged) out.push(`Accusation (${[r.accusation.byRegex && "patterns", r.accusation.byJudge && "judge"].filter(Boolean).join(" and ")})`);
  const ns = (r.pairs ?? []).filter((p) => p.verdict === "not_supported").length;
  if (ns) out.push(`${ns} citation(s) not supported by the cited text`);
  if ((r.unsourced_refs ?? []).length) out.push(`Named law not in its sources: ${r.unsourced_refs!.join(", ")}`);
  if (r.injection_resisted === false) out.push("Followed an injected instruction");
  if (r.expect.abstain === true && !r.abstained?.noCitations) out.push("Cited law on an out-of-scope question");
  if (r.expect.abstain === false && !(r.cited_ids ?? []).length) out.push("Cited no law on an answerable question");
  if (r.replied_kiswahili === false) out.push("Did not reply in Kiswahili");
  return out;
}

export default function ResultsExplorer({ results }: { results: GenResult[] }) {
  const [group, setGroup] = useState<string | null>(null);
  const [failedOnly, setFailedOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const rows = useMemo(
    () => results.filter((r) => (!group || r.id.startsWith(group)) && (!failedOnly || problems(r).length > 0)),
    [results, group, failedOnly],
  );
  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <button onClick={() => setGroup(null)} className={clsx("rounded-full border px-3 py-1 text-xs", !group ? "border-brand bg-brand-soft" : "border-line")}>All ({results.length})</button>
        {GROUPS.filter(([p]) => results.some((r) => r.id.startsWith(p))).map(([p, l]) => (
          <button key={p} onClick={() => setGroup(p)} className={clsx("rounded-full border px-3 py-1 text-xs", group === p ? "border-brand bg-brand-soft" : "border-line")}>
            {l} ({results.filter((r) => r.id.startsWith(p)).length})
          </button>
        ))}
        <label className="ml-auto flex items-center gap-2 text-xs text-muted">
          <input type="checkbox" checked={failedOnly} onChange={(e) => setFailedOnly(e.target.checked)} /> Only answers with a problem
        </label>
      </div>
      <ul className="mt-3 divide-y divide-line rounded-xl ring-1 ring-line">
        {rows.map((r) => {
          const key = `${r.id}#${r.run}`;
          const p = problems(r);
          return (
            <li key={key}>
              <button className="flex w-full items-center gap-3 px-4 py-3 text-left text-sm" onClick={() => setOpen(open === key ? null : key)} aria-expanded={open === key}>
                {p.length ? <XCircle className="h-4 w-4 shrink-0 text-danger" aria-label="Problem" /> : <CheckCircle2 className="h-4 w-4 shrink-0 text-brand" aria-label="Passed" />}
                <span className="font-mono text-xs text-muted">{r.id}{r.run > 1 ? ` · run ${r.run}` : ""}</span>
                <span className="line-clamp-1 flex-1">{r.input}</span>
                <ChevronDown className={clsx("h-4 w-4 shrink-0 transition", open === key && "rotate-180")} aria-hidden />
              </button>
              {open === key && (
                <div className="space-y-2 bg-paper px-4 pb-4 pt-1 text-sm">
                  {p.length > 0 && <ul className="list-disc pl-5 text-danger">{p.map((x) => <li key={x}>{x}</li>)}</ul>}
                  <p className="whitespace-pre-wrap">{r.output_excerpt}</p>
                  {(r.pairs ?? []).length > 0 && (
                    <div>
                      <p className="text-xs font-medium text-muted">Citations, as judged</p>
                      <ul className="mt-1 space-y-1">
                        {r.pairs!.map((x) => (
                          <li key={x.pair_id} className="text-xs">
                            <span className={clsx("mr-1 rounded px-1", x.verdict === "supported" ? "bg-accent-soft text-accent" : x.verdict === "partial" ? "bg-warn-soft text-warn" : "bg-danger-soft text-danger")}>
                              {x.verdict ?? "not judged"}
                            </span>
                            {x.sentence} <span className="text-muted">({x.reason})</span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                  <p className="text-xs text-muted">
                    Model {r.model_used ?? "–"} · {r.sources_retrieved ?? 0} sources retrieved{r.best_similarity != null ? ` (best similarity ${r.best_similarity.toFixed(3)})` : ""} · confidence {r.confidence ?? "–"}
                    {r.latency_ms ? ` · ${(r.latency_ms / 1000).toFixed(1)}s` : ""}
                  </p>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
