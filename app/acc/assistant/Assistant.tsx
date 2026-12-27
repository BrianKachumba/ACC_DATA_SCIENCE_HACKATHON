"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/use-router";
import { ArrowRight } from "lucide-react";
import { Badge, Button, Card, ErrorBox, Input, Person } from "@/components/ui";
import { StagedProgress } from "@/components/Progress";
import type { PlanView } from "@/lib/office/tools";
import MadeBy from "@/components/MadeBy";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/fetcher";

export type ProposalRow = {
  id: string;
  kind: string;
  title: string;
  detail: string[];
  payload?: { view?: PlanView } | null;
  status: "waiting" | "approved" | "rejected" | "out_of_date";
  outcome: string | null;
  created_at: string;
};
export type LetterWaiting = {
  id: string;
  complaint_id: string;
  body: string;
  verdict: string;
  findings: { text: string; message: string; level: string }[];
  reason: string | null;
  created_by: string | null;
  created_at: string;
  reference: string;
  officer: string;
};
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

const niceDates = (t: string) =>
  t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }));

/** Plain text with "- " lists; case references become links. */
function Answer({ text, refs }: { text: string; refs: Map<string, string> }) {
  const link = (t: string) =>
    niceDates(t.replace(/\*\*/g, ""))
      .split(/(ACC-\d{4}-\d+)/g)
      .map((p, i) =>
        refs.has(p) ? (
          <Link key={i} href={`/acc/complaints/${refs.get(p)}`} className="font-semibold text-brand underline underline-offset-2">
            {p}
          </Link>
        ) : (
          p
        ),
      );
  const blocks: { list: boolean; lines: string[] }[] = [];
  for (const l of text.split("\n")) {
    if (!l.trim()) continue;
    const list = /^\s*(?:[-•*]|\d+[.)])\s+/.test(l);
    const last = blocks[blocks.length - 1];
    if (list && last?.list) last.lines.push(l);
    else blocks.push({ list, lines: [l] });
  }
  return (
    <div className="space-y-2">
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

/** A plan for sharing out cases: what it does to deadlines, then who takes what and why. */
function Plan({ v, refs }: { v: PlanView; refs: Map<string, string> }) {
  const now = v.late_if_nothing_moves;
  const helps = now !== null && v.late_with_plan < now;
  const figures = [
    ...(now !== null ? [{ n: now, text: "late cases expected if nothing moves", tone: "" }] : []),
    { n: v.late_with_plan, text: "late cases expected with this plan", tone: helps ? "text-brand" : "" },
  ];
  return (
    <div className="mt-3">
      <dl className="flex flex-wrap gap-x-11 gap-y-3">
        {figures.map((f) => (
          <div key={f.text} className="flex flex-col-reverse justify-end">
            <dt className="text-sm text-muted">{f.text}</dt>
            <dd className={`text-3xl font-semibold tabular ${f.tone}`}>{f.n.toFixed(1)}</dd>
          </div>
        ))}
      </dl>
      <p className="mt-1 text-[13px] text-muted">
        Over the next {v.days} days, by simulation.{v.stays > 0 && ` ${v.stays} other case${v.stays === 1 ? "" : "s"} can stay where ${v.stays === 1 ? "it is" : "they are"}.`}
      </p>
      {now !== null && !helps && (
        <p className="mt-2 rounded-lg bg-warn-soft px-3 py-2 text-sm">
          This plan is not expected to lower the number of late cases. It gives the cases to someone who is in the office; leaving them where they are is also reasonable.
        </p>
      )}
      <ul className="mt-3 border-b border-line">
        {v.moves.map((m) => (
          <li key={m.reference} className="grid items-center gap-x-5 gap-y-1 border-t border-line py-3 sm:grid-cols-[1.1fr_1fr_1.2fr]">
            <span>
              {refs.has(m.reference) ? (
                <Link href={`/acc/complaints/${refs.get(m.reference)}`} className="font-semibold text-brand underline underline-offset-2">
                  {m.reference}
                </Link>
              ) : (
                m.reference
              )}
              <span className="block text-sm text-muted">{m.about}</span>
            </span>
            <span className="flex items-center gap-2">
              <ArrowRight className="h-4 w-4 shrink-0 text-brand" aria-label="goes to" />
              <Person name={m.to} />
            </span>
            <span className="text-sm text-muted first-letter:uppercase">{m.why}</span>
          </li>
        ))}
        {v.not_placed.map((u) => (
          <li key={u.reference} className="border-t border-line py-3 text-sm">
            {u.reference}: no officer fits. <span className="text-muted">{u.why}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Proposal({ p, refs, titled = true }: { p: ProposalRow; refs: Map<string, string>; titled?: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [state, setState] = useState<{ status: ProposalRow["status"]; outcome: string | null }>({ status: p.status, outcome: p.outcome });
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function decide(decision: "approve" | "reject") {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ status: ProposalRow["status"]; outcome: string }>(`/api/office/proposals/${p.id}`, {
        method: "PATCH",
        json: { decision },
        wait: decision === "approve" ? "Making the change" : undefined,
      });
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
    <li className="border-t border-line pt-4 first:border-0 first:pt-0">
      <p className="flex flex-wrap items-center gap-2 font-serif text-xl font-semibold leading-snug">
        {titled && niceDates(p.title)}
        {state.status !== "waiting" && (
          <Badge tone={state.status === "approved" ? "brand" : state.status === "out_of_date" ? "warn" : "neutral"}>
            {state.status === "approved" ? "Approved" : state.status === "rejected" ? "Rejected" : "Out of date"}
          </Badge>
        )}
      </p>
      {p.payload?.view ? (
        <Plan v={p.payload.view} refs={refs} />
      ) : (
        <ul className="mt-2 space-y-1">
          {p.detail.map((d, i) => (
            <li key={i}>{d}</li>
          ))}
        </ul>
      )}
      {state.outcome && <p className="mt-2 font-medium">{state.outcome}</p>}
      {error && <ErrorBox message={error} />}
      {state.status === "waiting" && (
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          <Button disabled={busy} busy={busy} onClick={() => decide("approve")}>
            {p.kind === "reassign" ? "Approve the plan" : "Approve"}
          </Button>
          <Button variant="secondary" disabled={busy} onClick={() => decide("reject")}>
            Reject
          </Button>
          <span className="text-sm text-muted">Nothing changes until you approve.</span>
        </div>
      )}
    </li>
  );
}

const planOnly = (r: { made_by: string; proposals: ProposalRow[] }) => r.made_by === "rules" && r.proposals.some((p) => p.payload?.view);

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
        <Link href={`/acc/complaints/${l.complaint_id}`} className="font-mono text-brand underline">
          {l.reference}
        </Link>{" "}
        from {l.officer}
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
        <Button size="sm" disabled={busy} onClick={() => decide("approve")}>
          Approve this wording
        </Button>
        <Button size="sm" variant="secondary" disabled={busy || note.trim().length < 3} onClick={() => decide("return")}>
          Send back
        </Button>
      </div>
      {error && <ErrorBox message={error} />}
    </li>
  );
}

export default function Assistant(props: {
  briefing: string;
  today: { label: string; n: number; late?: boolean }[];
  proposals: ProposalRow[];
  letters: LetterWaiting[];
  runs: RunRow[];
  rules: { id: string; readback: string; applies: number }[];
  references: { id: string; reference: string }[];
  example: { officer: string; toClose: string | null };
}) {
  const router = useRouter();
  const toast = useToast();
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [run, setRun] = useState<(RunRow & { proposals: ProposalRow[] }) | null>(null);
  const refs = new Map(props.references.map((r) => [r.reference, r.id]));
  const waiting = props.proposals.filter((p) => p.status === "waiting" && !run?.proposals.some((x) => x.id === p.id));
  const examples = [
    `${props.example.officer} is on leave for two weeks`,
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
      setRun(await api("/api/office/agent", { method: "POST", json: { question }, wait: false }));
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <form
          className="flex flex-wrap gap-2.5"
          onSubmit={(e) => {
            e.preventDefault();
            ask(q);
          }}
        >
          <Input
            aria-label="Ask the assistant"
            placeholder="For example: Achieng is on leave for two weeks"
            className="min-w-0 flex-[1_1_18rem] border-2 border-brand px-4 !text-lg"
            value={q}
            maxLength={600}
            onChange={(e) => setQ(e.target.value)}
          />
          <Button type="submit" size="lg" disabled={busy || q.trim().length < 2} busy={busy} className="px-8">
            {busy ? "Working…" : "Ask"}
          </Button>
        </form>
        <div className="flex flex-wrap gap-2">
          {examples.map((x) => (
            <button
              key={x}
              type="button"
              disabled={busy}
              onClick={() => ask(x)}
              className="min-h-10 rounded-full border border-line bg-card px-4 py-1.5 text-left text-sm hover:border-brand disabled:opacity-60"
            >
              {x}
            </button>
          ))}
        </div>
      </div>

      <div className="grid items-start gap-5 lg:grid-cols-[2fr_1fr]">
        <div className="space-y-5">
          {(busy || error || run) && (
            <Card>
              <div aria-live="polite" className="space-y-4">
                {error && <ErrorBox message={error} />}
                {busy ? (
                  <StagedProgress steps={["Looking at the caseload…", "Working out the answer…", "Checking every number against the record…"]} every={3500} />
                ) : (
                  run && (
                    <>
                      <p className="text-sm text-muted">{run.question}</p>
                      {/* A plan written by the rules says the same as the picture of it below, so only the picture is shown. */}
                      {!planOnly(run) && <Answer text={run.answer} refs={refs} />}
                      {run.proposals.length > 0 && (
                        <ul className={`space-y-4 ${planOnly(run) ? "" : "border-t border-line pt-4"}`}>
                          {run.proposals.map((p) => (
                            <Proposal key={p.id} p={p} refs={refs} />
                          ))}
                        </ul>
                      )}
                      <div className="flex flex-wrap items-center gap-2">
                        <MadeBy by={run.made_by} model={run.model} />
                        {run.made_by === "rules" && run.problems.length > 0 && (
                          <span className="text-[13px] text-muted">The AI&apos;s wording did not match the record, so the answer was written from the record instead.</span>
                        )}
                      </div>
                      {run.steps.length > 0 && (
                        <details className="text-sm">
                          <summary className="cursor-pointer text-brand underline underline-offset-2">
                            How it worked this out ({run.steps.length} step{run.steps.length > 1 ? "s" : ""})
                          </summary>
                          {planOnly(run) && (
                            <div className="mt-2">
                              <Answer text={run.answer} refs={refs} />
                            </div>
                          )}
                          <ol className="mt-2 list-decimal space-y-2 pl-5 text-muted">
                            {run.steps.map((s, i) => (
                              <li key={i}>
                                {TOOL_LABEL[s.tool] ?? s.tool}
                                {Object.keys(s.args ?? {}).length > 0 && (
                                  <span>
                                    {" "}
                                    (
                                    {Object.entries(s.args)
                                      .filter(([, v]) => v !== null && v !== undefined)
                                      .map(([k, v]) => `${k.replace(/_/g, " ")}: ${typeof v === "object" ? JSON.stringify(v) : v}`)
                                      .join(", ")}
                                    )
                                  </span>
                                )}
                                <pre className="mt-1 max-h-48 overflow-auto whitespace-pre-wrap rounded bg-paper p-2 font-mono text-[11px]">{JSON.stringify(s.result, null, 1)}</pre>
                              </li>
                            ))}
                          </ol>
                        </details>
                      )}
                    </>
                  )
                )}
              </div>
            </Card>
          )}

          {waiting.length + props.letters.length > 0 && (
            <Card>
              <h2 className="font-serif text-xl font-semibold">Waiting for you</h2>
              <ul className="mt-3 space-y-4">
                {props.letters.map((l) => (
                  <Letter key={l.id} l={l} />
                ))}
                {waiting.map((p) => (
                  <li key={p.id} className="border-t border-line pt-3 first:border-0 first:pt-0">
                    <details>
                      <summary className="cursor-pointer font-medium">{niceDates(p.title)}</summary>
                      <ul className="mt-3 pl-4">
                        <Proposal p={p} refs={refs} titled={false} />
                      </ul>
                    </details>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card className="space-y-2">
            <h2 className="font-serif text-xl font-semibold">Look at these first</h2>
            <Answer text={props.briefing} refs={refs} />
          </Card>

          {props.runs.length > 0 && (
            <Card>
              <h2 className="font-serif text-xl font-semibold">Earlier questions</h2>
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

        <div className="space-y-5">
          <Card>
            <h2 className="font-serif text-xl font-semibold">Today</h2>
            <ul className="mt-3 space-y-1.5">
              {props.today.map((x) => (
                <li key={x.label} className="flex items-baseline gap-3">
                  <span className={`min-w-7 text-2xl font-semibold tabular ${x.late && x.n > 0 ? "text-danger" : ""}`}>{x.n}</span>
                  {x.label}
                </li>
              ))}
            </ul>
          </Card>
          <Card className="space-y-2">
            <h2 className="font-serif text-xl font-semibold">Office rules</h2>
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
    </div>
  );
}
