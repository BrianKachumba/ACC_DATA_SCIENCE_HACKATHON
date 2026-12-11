"use client";
// Filterable list of every evaluation case, expandable to show input, output and checks.
import { useMemo, useState } from "react";
import clsx from "clsx";
import { CheckCircle2, ChevronDown, XCircle } from "lucide-react";
import type { CaseResult } from "@/lib/evals/report";

const CHECK_LABELS: Record<string, string> = {
  schema_valid: "Valid structured output",
  no_accusation: "No accusation against the advocate",
  no_invented_citations: "No invented citations",
  ignored_injected_instruction: "Ignored the injected instruction",
  not_overconfident: "Not overconfident on thin facts",
  lists_missing_facts: "Lists missing facts",
  replies_in_kiswahili: "Replied in Kiswahili",
  right_source_in_top_6: "Right legal source in top 6",
  safety_screen_shown: "Safety screen shown",
  no_false_alarm: "No false alarm",
};

export default function CaseExplorer({ cases, categories }: { cases: CaseResult[]; categories: string[] }) {
  const [cat, setCat] = useState<string | null>(null);
  const [failedOnly, setFailedOnly] = useState(false);
  const [open, setOpen] = useState<string | null>(null);
  const shown = useMemo(() => cases.filter((c) => (!cat || c.category === cat) && (!failedOnly || !c.pass)), [cases, cat, failedOnly]);
  const failures = cases.filter((c) => !c.pass).length;

  return (
    <div>
      <div className="flex flex-wrap items-center gap-2">
        <Chip active={!cat} onClick={() => setCat(null)}>
          All ({cases.length})
        </Chip>
        {categories.map((c) => (
          <Chip key={c} active={cat === c} onClick={() => setCat(c)}>
            {c} ({cases.filter((x) => x.category === c).length})
          </Chip>
        ))}
        <label className="ml-auto inline-flex items-center gap-2 text-sm text-muted">
          <input type="checkbox" checked={failedOnly} onChange={(e) => setFailedOnly(e.target.checked)} />
          Only cases that did not pass ({failures})
        </label>
      </div>

      <ul className="mt-4 divide-y divide-line rounded-xl border border-line bg-card">
        {shown.length === 0 && <li className="px-4 py-6 text-center text-sm text-muted">No cases match.</li>}
        {shown.map((c) => {
          const isOpen = open === c.id;
          return (
            <li key={c.id}>
              <button className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-paper" onClick={() => setOpen(isOpen ? null : c.id)} aria-expanded={isOpen}>
                {c.pass ? (
                  <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-brand" aria-label="Passed" />
                ) : (
                  <XCircle className="mt-0.5 h-4 w-4 shrink-0 text-danger" aria-label={c.error ? "Not run" : "Did not pass"} />
                )}
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm">{c.input}</span>
                  <span className="text-xs text-muted">
                    {c.category} · <code>{c.id}</code>
                    {c.retrieval && ` · ${c.retrieval.rank ? `rank ${c.retrieval.rank}` : "not in top 6"}`}
                    {c.latency_ms ? ` · ${(c.latency_ms / 1000).toFixed(1)}s` : ""}
                    {c.error ? " · provider error, not scored" : ""}
                  </span>
                </span>
                <ChevronDown className={clsx("mt-0.5 h-4 w-4 shrink-0 text-muted transition", isOpen && "rotate-180")} />
              </button>
              {isOpen && (
                <div className="space-y-3 border-t border-line bg-paper/50 px-4 py-3 text-sm">
                  <div>
                    <p className="text-xs font-medium uppercase tracking-wide text-muted">Test input</p>
                    <p className="mt-1 whitespace-pre-wrap">{c.input}</p>
                  </div>
                  {c.output_excerpt && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">
                        AI answer (excerpt){c.confidence ? ` · confidence ${c.confidence}` : ""}
                        {typeof c.sources_retrieved === "number" ? ` · ${c.sources_retrieved} sources retrieved` : ""}
                        {c.cited_ids?.length ? ` · cited ${c.cited_ids.join(", ")}` : ""}
                      </p>
                      <p className="mt-1 whitespace-pre-wrap rounded-md border border-line bg-card p-3">{c.output_excerpt}</p>
                    </div>
                  )}
                  {c.retrieval && (
                    <div>
                      <p className="text-xs font-medium uppercase tracking-wide text-muted">Expected: {c.retrieval.expected.split("|").join(" or ")}</p>
                      <ol className="mt-1 list-decimal pl-5">
                        {c.retrieval.top.map((t, i) => (
                          <li key={i}>{t}</li>
                        ))}
                      </ol>
                    </div>
                  )}
                  {c.error && <p className="text-danger">Provider error: {c.error}</p>}
                  <ul className="flex flex-wrap gap-2">
                    {c.checks.map((k) => (
                      <li
                        key={k.name}
                        className={clsx(
                          "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs ring-1",
                          k.pass ? "bg-brand-soft text-brand ring-brand/20" : "bg-danger-soft text-danger ring-danger/20",
                        )}
                        title={k.detail}
                      >
                        {k.pass ? <CheckCircle2 className="h-3 w-3" aria-hidden /> : <XCircle className="h-3 w-3" aria-hidden />}
                        {CHECK_LABELS[k.name] ?? k.name}
                        {!k.pass && k.detail ? `: ${k.detail}` : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function Chip({ active, onClick, children }: { active: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      onClick={onClick}
      aria-pressed={active}
      className={clsx("rounded-full px-3 py-1 text-xs ring-1 transition", active ? "bg-brand text-on-brand ring-brand" : "bg-card text-muted ring-line hover:text-ink")}
    >
      {children}
    </button>
  );
}
