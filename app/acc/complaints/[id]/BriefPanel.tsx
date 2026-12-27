"use client";
// The case brief: what is claimed, what the advocate answered, what is still open. Every point
// shows the facts it rests on; click one to read it.
import { useState } from "react";
import { Badge, Button, Card, ErrorBox } from "@/components/ui";
import MadeBy from "@/components/MadeBy";
import { api } from "@/lib/fetcher";
import { STANCE_LABEL, type Brief } from "@/lib/staff/brief";
import { AUTHOR_LABEL, type Fact } from "@/lib/staff/ledger";

export type SavedBrief = { facts_hash: string; brief: Brief; dropped: { text: string; why: string }[]; made_by: "ai" | "rules"; model: string | null; created_at: string };

function Refs({ refs, facts, open }: { refs: string[]; facts: Map<string, Fact>; open: (id: string) => void }) {
  return (
    <span className="ml-1 inline-flex flex-wrap gap-1 align-middle">
      {refs.map((r) => {
        const f = facts.get(r);
        return (
          <button key={r} type="button" onClick={() => open(r)} className="rounded bg-paper px-1.5 py-0.5 font-mono text-[11px] text-brand ring-1 ring-line hover:ring-brand" title={f ? `${AUTHOR_LABEL[f.who]}: ${f.text}` : r}>
            {r}
          </button>
        );
      })}
    </span>
  );
}

export default function BriefPanel({ complaintId, saved, ledger, factsHash }: { complaintId: string; saved: SavedBrief | null; ledger: Fact[]; factsHash: string }) {
  const [b, setB] = useState(saved);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [fact, setFact] = useState<string | null>(null);
  const facts = new Map(ledger.map((f) => [f.id, f]));
  const stale = !!b && b.facts_hash !== factsHash;
  const shown = fact ? facts.get(fact) : null;

  async function write() {
    setBusy(true);
    setError(null);
    try {
      setB((await api<{ brief: SavedBrief }>(`/api/complaints/${complaintId}/brief`, { method: "POST" })).brief);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h3 className="font-serif text-lg font-semibold">Case brief</h3>
            <p className="text-sm text-muted">What each side says, point by point. Read it, then check the parts marked disputed or not answered.</p>
          </div>
          <Button size="sm" variant={b && !stale ? "secondary" : "primary"} disabled={busy} onClick={write}>
            {busy ? "Reading the file…" : b ? "Write it again" : "Write the brief"}
          </Button>
        </div>
        {error && <ErrorBox message={error} />}
        {stale && <p className="rounded-lg bg-warn-soft p-3 text-sm ring-1 ring-warn/30">Something was added to the file after this brief was written. Write it again to include it.</p>}
        {b && (
          <>
            <MadeBy by={b.made_by} model={b.model} />
            {b.made_by === "rules" && <p className="text-xs text-muted">The matching of replies to allegations below is a rough guide: on test replies it was right about 2 times in 3. Read the reply itself before relying on it.</p>}
            <ul className="list-disc space-y-1 pl-5 text-sm">
              {b.brief.summary.map((p, i) => (
                <li key={i}>
                  {p.text}
                  <Refs refs={p.refs} facts={facts} open={setFact} />
                </li>
              ))}
            </ul>
            <div className="overflow-x-auto">
              <table className="w-full min-w-[36rem] text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-3">Complainant says</th>
                    <th className="py-1 pr-3">Advocate says</th>
                    <th className="py-1">Where it stands</th>
                  </tr>
                </thead>
                <tbody>
                  {b.brief.issues.map((x, i) => (
                    <tr key={i} className="border-t border-line/60 align-top">
                      <td className="w-[42%] py-2 pr-3">
                        <span className="block text-xs text-muted">{x.issue}</span>
                        {x.complainant.text}
                        <Refs refs={x.complainant.refs} facts={facts} open={setFact} />
                      </td>
                      <td className="w-[38%] py-2 pr-3">
                        {x.advocate ? (
                          <>
                            {x.advocate.text}
                            <Refs refs={x.advocate.refs} facts={facts} open={setFact} />
                          </>
                        ) : (
                          <span className="text-muted">Nothing yet</span>
                        )}
                      </td>
                      <td className="py-2">
                        <Badge tone={x.stance === "disputed" ? "warn" : x.stance === "agreed" ? "brand" : "neutral"}>{STANCE_LABEL[x.stance]}</Badge>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {b.brief.still_needed.length > 0 && (
              <div>
                <p className="text-sm font-medium">Would settle an open point</p>
                <ul className="mt-1 list-disc space-y-1 pl-5 text-sm">
                  {b.brief.still_needed.map((p, i) => (
                    <li key={i}>
                      {p.text}
                      <Refs refs={p.refs} facts={facts} open={setFact} />
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {b.dropped.length > 0 && (
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">
                  {b.dropped.length} point{b.dropped.length > 1 ? "s" : ""} the AI wrote {b.dropped.length > 1 ? "were" : "was"} left out because the file does not support {b.dropped.length > 1 ? "them" : "it"}
                </summary>
                <ul className="mt-1 list-disc pl-5">
                  {b.dropped.map((d, i) => (
                    <li key={i}>
                      “{d.text}”: {d.why}
                    </li>
                  ))}
                </ul>
              </details>
            )}
          </>
        )}
        {shown && (
          <div role="status" className="rounded-lg bg-paper p-3 text-sm ring-1 ring-line">
            <p className="text-xs text-muted">
              {shown.id} · {AUTHOR_LABEL[shown.who]}
              {shown.date ? ` · ${shown.date}` : ""}
            </p>
            <p className="mt-1">{shown.text}</p>
          </div>
        )}
      </Card>
      <Card>
        <details>
          <summary className="cursor-pointer font-medium">Every fact on this file, and who says it ({ledger.length})</summary>
          <ul className="mt-3 space-y-1.5 text-sm">
            {ledger.map((f) => (
              <li key={f.id} className="grid grid-cols-[2.5rem_8.5rem_1fr] gap-2">
                <span className="font-mono text-xs text-brand">{f.id}</span>
                <span className="text-xs text-muted">
                  {AUTHOR_LABEL[f.who]}
                  {f.date ? <span className="block">{f.date}</span> : null}
                </span>
                <span>{f.text}</span>
              </li>
            ))}
          </ul>
        </details>
      </Card>
    </div>
  );
}
