"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Badge, Button, Card, ErrorBox, Input } from "@/components/ui";
import MadeBy from "@/components/MadeBy";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/fetcher";

export type ProposalRow = { id: string; kind: string; title: string; detail: string[]; status: "waiting" | "approved" | "rejected" | "out_of_date"; outcome: string | null; created_at: string };
export type LetterWaiting = { id: string; complaint_id: string; body: string; verdict: string; findings: { text: string; message: string; level: string }[]; reason: string | null; created_by: string | null; created_at: string; reference: string; officer: string };
type StepRow = { tool: string; args: Record<string, unknown>; result: Record<string, unknown> };
export type RunRow = { id: string; question: string; answer: string; made_by: "ai" | "rules"; model: string | null; steps: StepRow[]; problems: { kind: string; text: string }[]; created_at?: string };

const TOOL_LABEL: Record<string, string> = {
  office_today: "Looked at today's caseload",
  count_cases: "Counted cases",
  list_cases: "Listed cases",
  plan_work: "Worked out who could take the cases",
  propose_plan: "Prepared a plan for approval",
  forecast_deadlines: "Played the caseload forward 1,000 times",
  find_patterns: "Looked for repeated names and similar stories",
  check_case: "Checked the case step by step",
  send_back: "Prepared to send the case back",
  make_rule: "Wrote the rule",
  quarter_report: "Added up the quarter",
};

/** Plain text with "- " lists; case references become links. */
function Answer({ text, refs }: { text: string; refs: Map<string, string> }) {
  const link = (t: string) =>
    t.replace(/\*\*/g, "").split(/(ACC-\d{4}-\d+)/g).map((p, i) => (refs.has(p) ? <Link key={i} href={`/acc/complaints/${refs.get(p)}`} className="font-mono text-brand underline">{p}</Link> : p));
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const l of text.split("\n")) {
    if (!l.trim()) continue;
    const list = /^\s*(?:[-•*]|\d+[.)])\s+/.test(l);
    const last = blocks[blocks.length - 1];
    if (list && last?.list) last.lines.push(l);
    else blocks.push({ list, lines: [l] });
  }
  return (
    <div className="space-y-2 text-sm">
      {blocks.map((b, i) =>
        b.list ? (
          <ul key={i} className="list-disc space-y-0.5 pl-5">
            {b.lines.map((l, j) => (
              <li key={j}>{link(l.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, ""))}</li>
            ))}
          </ul>
        ) : (
          <p key={i}>{link(b.lines[0])}</p>
        ),
      )}
    </div>
  );
}

function Proposal({ p }: { p: ProposalRow }) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<{ status: ProposalRow["status"]; outcome: string | null }>({ status: p.status, outcome: p.outcome });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function decide(decision: "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ status: ProposalRow["status"]; outcome: string }>(`/api/office/proposals/${p.id}`, { method: "PATCH", json: { decision } });
      setState(r);
      toast(r.outcome, r.status === "out_of_date" ? "error" : "success");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <li className="rounded-lg p-3 ring-1 ring-line">
      <p className="flex flex-wrap items-center gap-2 text-sm font-medium">
        {p.title}
        {state.status !== "waiting" && <Badge tone={state.status === "approved" ? "brand" : state.status === "out_of_date" ? "warn" : "neutral"}>{state.status === "approved" ? "Approved" : state.status === "rejected" ? "Rejected" : "Out of date"}</Badge>}
      </p>
      <ul className="mt-1 list-disc pl-5 text-sm text-muted">
        {p.detail.map((d, i) => (
          <li key={i}>{d}</li>
        ))}
      </ul>
      {state.outcome && <p className="mt-1 text-sm">{state.outcome}</p>}
      {error && <ErrorBox message={error} />}
      {state.status === "waiting" && (
        <div className="mt-2 flex gap-2">
          <Button size="sm" disabled={busy} onClick={() => decide("approve")}>Approve</Button>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => decide("reject")}>Reject</Button>
        </div>
      )}
    </li>
  );
}

function Letter({ l }: { l: LetterWaiting }) {
  const router = useRouter();
  const toast = useToast();
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function decide(decision: "approve" | "return") {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/complaints/${l.complaint_id}/letters`, { method: "PATCH", json: { letter_id: l.id, decision, note } });
      toast(decision === "approve" ? "Approved: the officer can send it" : "Sent back to the officer");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  }
  return (
    <li className="rounded-lg p-3 text-sm ring-1 ring-line">
      <p className="flex flex-wrap items-center gap-2">
        <Link href={`/acc/complaints/${l.complaint_id}`} className="font-mono text-brand underline">{l.reference}</Link> from {l.officer}
      </p>
      {l.reason && <p className="mt-1">Officer&apos;s reason: {l.reason}</p>}
      <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-paper p-3 font-sans">{l.body}</pre>
      {l.findings.length > 0 && (
        <ul className="mt-2 list-disc pl-5">
          {l.findings.map((f, i) => (
            <li key={i}>
              “{f.text}”: {f.message}
            </li>
          ))}
        </ul>
      )}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        <Input aria-label="Note to the officer" placeholder="Note to the officer" className="max-w-sm" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
        <Button size="sm" disabled={busy} onClick={() => decide("approve")}>Approve this wording</Button>
        <Button size="sm" variant="secondary" disabled={busy || note.trim().length < 3} onClick={() => decide("return")}>Send back</Button>
      </div>
      {error && <ErrorBox message={error} />}
    </li>
  );
}

export default function Assistant(props: { briefing: string; proposals: ProposalRow[]; letters: LetterWaiting[]; runs: RunRow[]; rules: { id: string; readback: string; applies: number }[]; references: { id: string; reference: string }[]; example: { officer: string; toClose: string | null } }) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<(RunRow & { proposals: ProposalRow[] }) | null>(null);
  const refs = new Map(props.references.map((r) => [r.reference, r.id]));
  const waiting = props.proposals.filter((p) => p.status === "waiting" && !run?.proposals.some((x) => x.id === p.id));
  const examples = [
    `${props.example.officer} is on leave next week`,
    "How likely are we to miss deadlines this quarter?",
    "Which county has the most overdue cases?",
    "Is any advocate being named repeatedly?",
    ...(props.example.toClose ? [`Is ${props.example.toClose} ready to close?`] : []),
    "Send me any client money complaint over KSh 500,000",
  ];
  async function ask(question: string) {
    if (question.trim().length < 2) return;
    setQ(question);
    setBusy(true);
    setError(null);
    try {
      setRun(await api("/api/office/agent", { method: "POST", json: { question } }));
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="grid gap-6 lg:grid-cols-[1.6fr_1fr]">
      <div className="space-y-6">
        <Card className="space-y-3">
          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              ask(q);
            }}
          >
            <Input aria-label="Ask the assistant" placeholder="Ask about the caseload" className="min-w-[14rem] flex-1" value={q} maxLength={600} onChange={(e) => setQ(e.target.value)} />
            <Button type="submit" disabled={busy || q.trim().length < 2}>{busy ? "Working…" : "Ask"}</Button>
          </form>
          <div className="flex flex-wrap gap-1.5">
            {examples.map((x) => (
              <button key={x} type="button" disabled={busy} onClick={() => ask(x)} className="rounded-full border border-line px-3 py-1 text-xs hover:border-brand">
                {x}
              </button>
            ))}
          </div>
          {error && <ErrorBox message={error} />}
          {run && (
            <div className="space-y-3 border-t border-line pt-3" aria-live="polite">
              <p className="text-sm font-medium">{run.question}</p>
              <Answer text={run.answer} refs={refs} />
              {run.proposals.length > 0 && (
                <ul className="space-y-2">
                  {run.proposals.map((p) => (
                    <Proposal key={p.id} p={p} />
                  ))}
                </ul>
              )}
              <div className="flex flex-wrap items-center gap-2">
                <MadeBy by={run.made_by} model={run.model} />
                {run.made_by === "rules" && run.problems.length > 0 && <span className="text-xs text-muted">The AI&apos;s wording did not match the record, so the answer was written from the record instead.</span>}
              </div>
              {run.steps.length > 0 && (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer">How it worked this out ({run.steps.length} step{run.steps.length > 1 ? "s" : ""})</summary>
                  <ol className="mt-2 list-decimal space-y-2 pl-5">
                    {run.steps.map((s, i) => (
                      <li key={i}>
                        {TOOL_LABEL[s.tool] ?? s.tool}
                        {Object.keys(s.args ?? {}).length > 0 && <span> ({Object.entries(s.args).filter(([, v]) => v !== null && v !== undefined).map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "object" ? JSON.stringify(v) : v}`).join(", ")})</span>}
                        <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-paper p-2 font-mono text-[11px]">{JSON.stringify(s.result, null, 1)}</pre>
                      </li>
                    ))}
                  </ol>
                </details>
              )}
            </div>
          )}
        </Card>

        <Card className="space-y-2">
          <h2 className="font-serif text-lg font-semibold">Today</h2>
          <Answer text={props.briefing} refs={refs} />
        </Card>

        {props.runs.length > 0 && (
          <Card>
            <h2 className="font-serif text-lg font-semibold">Earlier questions</h2>
            <ul className="mt-2 divide-y divide-line">
              {props.runs.map((r) => (
                <li key={r.id} className="py-2">
                  <details>
                    <summary className="cursor-pointer text-sm">{r.question}</summary>
                    <div className="mt-2 space-y-2">
                      <Answer text={r.answer} refs={refs} />
                      <MadeBy by={r.made_by} model={r.model} />
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>

      <div className="space-y-6">
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold">Waiting for you</h2>
          {waiting.length + props.letters.length === 0 && <p className="text-sm text-muted">Nothing is waiting.</p>}
          <ul className="space-y-2">
            {props.letters.map((l) => (
              <Letter key={l.id} l={l} />
            ))}
            {waiting.map((p) => (
              <Proposal key={p.id} p={p} />
            ))}
          </ul>
        </Card>
        <Card className="space-y-2">
          <h2 className="font-serif text-lg font-semibold">Office rules</h2>
          <p className="text-sm text-muted">Write a rule in the box above, for example “Send me any client money complaint over KSh 500,000”.</p>
          {props.rules.length === 0 && <p className="text-sm">No rules yet.</p>}
          <ul className="space-y-2 text-sm">
            {props.rules.map((r) => (
              <li key={r.id} className="rounded-lg bg-paper p-3">
                {r.readback}
                <span className="mt-1 flex items-center justify-between gap-2 text-xs text-muted">
                  Applies to {r.applies} open case{r.applies === 1 ? "" : "s"} now
                  <button
                    type="button"
                    className="underline"
                    onClick={async () => {
                      try {
                        await api(`/api/office/rules/${r.id}`, { method: "DELETE" });
                        toast("Rule switched off");
                        router.refresh();
                      } catch (e) {
                        toast((e as Error).message, "error");
                      }
                    }}
                  >
                    Switch off
                  </button>
                </span>
              </li>
            ))}
          </ul>
        </Card>
      </div>
    </div>
  );
}
