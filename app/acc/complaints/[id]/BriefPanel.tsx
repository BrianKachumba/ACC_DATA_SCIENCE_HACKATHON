"use client";
// The case brief: what is claimed, what the advocate answered, what is still open. Every point
// shows the facts it rests on; click one to read it.
import { useState } from "react";
import { Badge, Button, Card, ErrorBox } from "@/components/ui";
import MadeBy from "@/components/MadeBy";
import { readableDates } from "@/lib/config/acc";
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
          <button
            key={r}
            type="button"
            onClick={() => open(r)}
            className="min-h-6 rounded-md bg-brand-soft px-1.5 text-xs font-semibold text-brand hover:ring-1 hover:ring-brand"
            title={f ? `${AUTHOR_LABEL[f.who]}: ${f.text}` : r}
          >
            {r}
          </button>
        );
      })}
    </span>
  );
}

export default function BriefPanel({
  complaintId,
  saved,
  ledger,
  factsHash,
  onAsk,
}: {
  complaintId: string;
  saved: SavedBrief | null;
  ledger: Fact[];
  factsHash: string;
  /** Opens the letter to the advocate. */ onAsk?: () => void;
}) {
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
      setB((await api<{ brief: SavedBrief }>(`/api/complaints/${complaintId}/brief`, { method: "POST", wait: "Reading the file" })).brief);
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
            <h2 className="font-serif text-2xl font-semibold">Case brief</h2>
            <p className="mt-0.5 text-muted">Both sides, point by point. Tap a fact number to see where it comes from.</p>
          </div>
          <Button size="sm" variant={b && !stale ? "secondary" : "primary"} disabled={busy} onClick={write} busy={busy}>
            {busy ? "Reading the file…" : b ? "Write it again" : "Write the brief"}
          </Button>
        </div>
        {error && <ErrorBox message={error} />}
        {stale && <p className="rounded-lg bg-warn-soft p-3 text-sm ring-1 ring-warn/30">Something was added to the file after this brief was written. Write it again to include it.</p>}
        {b && (
          <>
            <MadeBy by={b.made_by} model={b.model} />
            {b.made_by === "rules" && (
              <p className="text-xs text-muted">
                The matching of replies to allegations below is a rough guide: on test replies it was right about 2 times in 3. Read the reply itself before relying on it.
              </p>
            )}
            <ul className="space-y-1.5">
              {b.brief.summary.map((p, i) => (
                <li key={i}>
                  {readableDates(p.text)}
                  <Refs refs={p.refs} facts={facts} open={setFact} />
                </li>
              ))}
            </ul>
            <div role="table" aria-label="Both sides, point by point">
              <div role="row" className="hidden gap-7 pb-2 text-sm font-semibold text-muted md:grid md:grid-cols-[1.15fr_1.1fr_9rem]">
                <span role="columnheader">Complainant says</span>
                <span role="columnheader">Advocate says</span>
                <span role="columnheader">Where it stands</span>
              </div>
              {b.brief.issues.map((x, i) => (
                <div role="row" key={i} className="grid gap-x-7 gap-y-2 border-t border-line py-4 md:grid-cols-[1.15fr_1.1fr_9rem]">
                  <div role="cell">
                    <span className="block text-[13px] text-muted">{x.issue}</span>
                    {readableDates(x.complainant.text)}
                    <Refs refs={x.complainant.refs} facts={facts} open={setFact} />
                  </div>
                  <div role="cell">
                    <span className="block text-[13px] text-muted md:hidden">Advocate</span>
                    {x.advocate ? (
                      <>
                        {readableDates(x.advocate.text)}
                        <Refs refs={x.advocate.refs} facts={facts} open={setFact} />
                      </>
                    ) : (
                      <span className="text-muted">Nothing yet</span>
                    )}
                  </div>
                  <div role="cell">
                    <Badge tone={x.stance === "disputed" ? "accent" : x.stance === "agreed" ? "brand" : "warn"}>{STANCE_LABEL[x.stance]}</Badge>
                  </div>
                </div>
              ))}
            </div>
            {b.brief.still_needed.length > 0 && (
              <div className="flex flex-wrap items-end justify-between gap-4 border-t border-line pt-4">
                <div className="min-w-0 flex-[1_1_20rem]">
                  <p className="font-semibold">Still needed</p>
                  <ul className="mt-1 space-y-1">
                    {b.brief.still_needed.map((p, i) => (
                      <li key={i}>
                        {readableDates(p.text)}
                        <Refs refs={p.refs} facts={facts} open={setFact} />
                      </li>
                    ))}
                  </ul>
                </div>
                {onAsk && <Button onClick={onAsk}>Draft a letter asking for it</Button>}
              </div>
            )}
            {b.dropped.length > 0 && (
              <details className="text-xs text-muted">
                <summary className="cursor-pointer">
                  {b.dropped.length} point{b.dropped.length > 1 ? "s" : ""} the AI wrote {b.dropped.length > 1 ? "were" : "was"} left out because the file does not support{" "}
                  {b.dropped.length > 1 ? "them" : "it"}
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
          <div role="status" className="sticky bottom-4 rounded-xl bg-card p-4 shadow-xl ring-1 ring-line">
            <button type="button" onClick={() => setFact(null)} className="float-right min-h-8 px-2 text-sm text-brand underline">
              Close
            </button>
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
