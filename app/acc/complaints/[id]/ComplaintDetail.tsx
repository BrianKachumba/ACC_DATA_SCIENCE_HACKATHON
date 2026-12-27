"use client";
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/use-router";
import clsx from "clsx";
import { voteLevel, type VoteLevel } from "@/lib/triage-vote";
import { Badge, Breadcrumbs, Button, Card, ErrorBox, Label, Select, Spinner, Textarea } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { Citations, type CitationView } from "@/components/ai";
import { COMPLAINT_CATEGORIES, isOverdue } from "@/lib/config/acc";
import { STATUS_LABELS, allowedNextStatuses, canWorkCase, isReturn, type ComplaintStatus } from "@/lib/workflow/status";
import type { ComplaintPack } from "@/lib/ai/schemas";
import { SOURCE_LABELS, intakeAttribution } from "@/lib/intake/review";
import { CHANNEL_LABELS } from "@/lib/analytics";
import { api } from "@/lib/fetcher";
import SimilarPanel from "./SimilarPanel";
import { CaseSteps, ShieldTick } from "./CaseSteps";
import AdvocateReplyPanel, { type AdvocateReply, type ReplyLinkRow } from "./AdvocateReplyPanel";
import BriefPanel, { type SavedBrief } from "./BriefPanel";
import EvidenceDesk, { type PaperRow } from "./EvidenceDesk";
import type { LetterRow } from "./LetterDesk";
import type { Fact } from "@/lib/staff/ledger";
import MessagesPanel, { type OutboundRow } from "./MessagesPanel";
export type { OutboundRow };

type Complaint = {
  id: string;
  reference_number: string;
  status: ComplaintStatus;
  category: string | null;
  assigned_officer_id: string | null;
  due_date: string | null;
  clock_paused_at?: string | null;
  paused_days?: number | null;
  submitted_at: string;
  intake_channel?: string | null;
  received_at?: string | null;
  structured_json: ComplaintPack;
};
type Source = { id: string; source_text: string; file_name: string | null; created_at: string; retain_until: string };
type Milestone = { id: string; occurred_on: string; kind: string; raw_text: string; advocate_advice_text: string | null };
type Triage = {
  id: string;
  suggested_category: string;
  completeness_score: number;
  urgency: "low" | "medium" | "high";
  urgency_reason: string | null;
  missing_items_json: string[];
  relevant_provisions_json: { provision: string; why_relevant: string; source_id: string }[];
  citations_json: CitationView[];
  rationale: string;
  officer_overrode: boolean;
  model_used: string | null;
  created_at: string;
  /** Consensus voting (migration 0011): runs per category, plus _answered and _requested. */
  category_votes?: Record<string, number> | null;
  category_agreement?: number | null;
};
type Event = { id: string; actor_id: string | null; event_type: string; payload_json: Record<string, unknown>; created_at: string };

type TriageCalibration = Partial<Record<VoteLevel, { k: number; n: number }>>;

const TABS = ["Brief", "Overview", "Original", "Timeline", "Evidence", "AI triage", "Similar", "Advocate reply", "Notes", "Activity", "Messages"] as const;

const INFO_TEMPLATES = [
  "Please send copies of any receipts or proof of payment to the advocate.",
  "Please send copies of any written messages or letters between you and the advocate about this matter.",
  "Please confirm the dates of your most recent contact with the advocate.",
];

export default function ComplaintDetail(props: {
  me: { id: string; role: "officer" | "supervisor" };
  complaint: Complaint;
  milestones: Milestone[];
  triage: Triage | null;
  triageCalibration?: TriageCalibration | null;
  events: Event[];
  staff: { id: string; full_name: string | null; role: string }[];
  views: { id: string; actor_id: string | null; action: string; created_at: string }[];
  sources: Source[];
  replyLinks: ReplyLinkRow[];
  replies: AdvocateReply[];
  outbound: OutboundRow[];
  papers: PaperRow[];
  letters: LetterRow[];
  brief: SavedBrief | null;
  ledger: Fact[];
  factsHash: string;
  ruleNotes: string[];
  integrity?: { ok: boolean; events: number; unchanged: boolean; chainOk: boolean } | null;
}) {
  const router = useRouter();
  const { complaint: c, triage, me } = props;
  const [tab, setTab] = useState<(typeof TABS)[number]>(props.brief ? "Brief" : "Overview");
  const [moving, setMoving] = useState(false);
  const [writing, setWriting] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const toast = useToast();
  const name = (id: string | null) => props.staff.find((s) => s.id === id)?.full_name ?? (id ? "Complainant" : "System");
  const pack = c.structured_json;
  const isIntake = !!c.intake_channel && c.intake_channel !== "portal";
  // Intake complaints have no portal timeline or messages; portal complaints have no "Original".
  const tabs = TABS.filter((t) => (isIntake ? t !== "Timeline" : t !== "Original"));

  async function run(fn: () => Promise<unknown>) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast("Updated");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  const mine = canWorkCase(me, c);
  // An unassigned new complaint can be taken by starting the review.
  const canTake = !c.assigned_officer_id && c.status === "submitted";
  const next = mine || canTake ? allowedNextStatuses(c.status, me.role).filter((t) => t.to !== "info_requested") : [];
  const overdue = isOverdue(c);

  return (
    <div className="space-y-4">
      <Breadcrumbs items={[{ label: "Queue", href: "/acc" }, { label: c.reference_number }]} />
      <div className="!mt-0 flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
        <div className="min-w-0 flex-[1_1_24rem]">
          <h1 className="font-serif text-3xl font-semibold leading-tight tracking-tight">{c.category ?? "Not yet categorised"}</h1>
          <p className="mt-1.5 text-muted">
            <strong className="font-semibold text-ink">{c.reference_number}</strong>
            {pack.complainant_details?.name && `, from ${pack.complainant_details.name}`}
            {pack.complainant_details?.county && `, ${pack.complainant_details.county}`}. Came by {(CHANNEL_LABELS[c.intake_channel ?? "portal"] ?? "Portal").toLowerCase()}.{" "}
            {c.assigned_officer_id ? `With ${name(c.assigned_officer_id)}.` : "No officer yet."}
          </p>
        </div>
        <div className="flex flex-wrap gap-2.5">
          {me.role === "supervisor" && (
            <Select
              aria-label="Give this complaint to an officer"
              className="min-h-11 !w-auto font-semibold sm:min-h-10"
              value=""
              onChange={(e) => e.target.value && run(() => api(`/api/complaints/${c.id}/assign`, { method: "POST", json: { officer_id: e.target.value } }))}
            >
              <option value="">{c.assigned_officer_id ? "Give to another officer" : "Give to an officer"}</option>
              {props.staff.map((s) => <option key={s.id} value={s.id}>{s.full_name} ({s.role})</option>)}
            </Select>
          )}
          <Link href={`/acc/complaints/${c.id}/print`} className="inline-flex min-h-11 items-center rounded-lg border border-line bg-card px-4 text-sm font-semibold hover:bg-paper sm:min-h-10">Print the pack</Link>
          {!c.assigned_officer_id && (
            <Button variant={next.length ? "secondary" : "primary"} disabled={busy} onClick={() => run(() => api(`/api/complaints/${c.id}/assign`, { method: "POST", json: { officer_id: me.id } }))}>Assign to me</Button>
          )}
          {next.length > 0 && <Button aria-expanded={moving} disabled={busy} onClick={() => setMoving(!moving)}>Move the case</Button>}
        </div>
      </div>

      {moving && next.length > 0 && <StatusActions complaintId={c.id} from={c.status} transitions={next} busy={busy} run={(fn) => run(async () => { await fn(); setMoving(false); })} />}

      <CaseSteps c={c} events={props.events} links={props.replyLinks} replies={props.replies} overdue={overdue} />
      {props.integrity && (
        <p
          className={clsx("flex items-center gap-2 text-sm font-semibold", props.integrity.ok ? "text-brand" : "text-danger")}
          title="Checked by recomputing the filing receipt and every event's fingerprint in the database (migration 0012)."
        >
          <ShieldTick ok={props.integrity.ok} />
          {props.integrity.ok
            ? `Record unchanged since it was filed. ${props.integrity.events} event${props.integrity.events === 1 ? "" : "s"} checked.`
            : `${props.integrity.unchanged ? "" : "The complaint has changed since it was filed. "}${props.integrity.chainOk ? "" : "The record of events has been altered."}`}
        </p>
      )}

      {!mine && !canTake && (
        <p className="rounded-lg bg-paper px-4 py-3 text-sm ring-1 ring-line">
          {c.assigned_officer_id ? `This complaint is with ${name(c.assigned_officer_id)}. You can read it and add notes; a supervisor can reassign it.` : "Assign this complaint to yourself to work on it."}
        </p>
      )}
      {props.ruleNotes.length > 0 && (
        <p className="rounded-lg bg-warn-soft px-4 py-3 text-sm ring-1 ring-warn/30">Office rules on this complaint: {props.ruleNotes.join("; ")}.</p>
      )}
      {error && <ErrorBox message={error} />}

      <div role="tablist" aria-label="Complaint" className="flex gap-3 overflow-x-auto border-b border-line sm:gap-4">
        {tabs.map((t) => (
          <button key={t} role="tab" aria-selected={tab === t} onClick={() => { setWriting(false); setTab(t); }} className={clsx("whitespace-nowrap border-b-[3px] px-1 py-2.5 text-[15px]", tab === t ? "border-brand font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}>
            {t}
            {t === "AI triage" && triage && !triage.officer_overrode && <span className="ml-1 inline-block h-2 w-2 rounded-full bg-accent" />}
          </button>
        ))}
      </div>

      {tab === "Overview" && (
        <div className="grid gap-4 md:grid-cols-2">
          <Card>
            <h3 className="font-semibold">Complainant</h3>
            <dl className="mt-2 space-y-1 text-sm">
              <div><dt className="inline text-muted">Name: </dt><dd className="inline">{pack.complainant_details?.name ?? "—"}</dd></div>
              <div><dt className="inline text-muted">Email: </dt><dd className="inline">{pack.complainant_details?.email ?? "—"}</dd></div>
              <div><dt className="inline text-muted">Phone: </dt><dd className="inline">{pack.complainant_details?.phone ?? "—"}</dd></div>
              <div><dt className="inline text-muted">County: </dt><dd className="inline">{pack.complainant_details?.county ?? "—"}</dd></div>
              <div><dt className="inline text-muted">Case type: </dt><dd className="inline">{pack.case_type ?? "—"}</dd></div>
              {pack.assisted && (
                <div><dt className="inline text-muted">Lodged with help: </dt><dd className="inline">{pack.assisted.desk_officer}, {pack.assisted.centre}</dd></div>
              )}
              {pack.intake && (
                <div className="pt-1 text-xs text-muted">No HakiLens account: update the complainant by phone or email. {intakeAttribution(pack.intake)}{pack.intake.facts_total > 0 && ` ${pack.intake.facts_verified} of ${pack.intake.facts_total} AI-extracted facts were found word for word in the original.`}</div>
              )}
            </dl>
          </Card>
          <Card>
            <h3 className="font-semibold">Advocate</h3>
            <dl className="mt-2 space-y-1 text-sm">
              <div><dt className="inline text-muted">Name: </dt><dd className="inline">{pack.advocate_details?.name ?? "—"}</dd></div>
              <div><dt className="inline text-muted">LSK number: </dt><dd className="inline">{pack.advocate_details?.lsk_number ?? "—"}</dd></div>
              <div><dt className="inline text-muted">Firm: </dt><dd className="inline">{pack.advocate_details?.firm ?? "—"}</dd></div>
            </dl>
          </Card>
          <Card className="md:col-span-2">
            <h3 className="font-semibold">Chronology <span className="text-xs font-normal text-muted">{isIntake ? "(as received; not confirmed by the complainant)" : "(as stated by the complainant)"}</span></h3>
            <ol className="mt-2 space-y-2 text-sm">
              {pack.chronology.map((e, i) => (
                <li key={i} className="grid grid-cols-[110px_1fr] gap-2">
                  <span className="text-muted">{e.date}</span>
                  <span>{e.fact} <Badge>{SOURCE_LABELS[e.source] ?? "user stated"}</Badge></span>
                </li>
              ))}
            </ol>
          </Card>
          <Card><h3 className="font-semibold">Issues raised</h3><ul className="mt-2 list-disc pl-5 text-sm">{pack.issues_raised.map((x, i) => <li key={i}>{x}</li>)}</ul></Card>
          <Card><h3 className="font-semibold">Documents listed</h3><ul className="mt-2 list-disc pl-5 text-sm">{pack.documents_list.map((x, i) => <li key={i}>{x}</li>)}</ul></Card>
          <Card><h3 className="font-semibold">Outcome sought</h3><p className="mt-2 text-sm">{pack.outcome_sought}</p></Card>
          <Card><h3 className="font-semibold">Missing information</h3><ul className="mt-2 list-disc pl-5 text-sm">{pack.missing_information.map((x, i) => <li key={i}>{x}</li>)}</ul></Card>
        </div>
      )}

      {tab === "Brief" && <BriefPanel complaintId={c.id} saved={props.brief} ledger={props.ledger} factsHash={props.factsHash} onAsk={mine ? () => { setWriting(true); setTab("Messages"); } : undefined} />}

      {tab === "Original" && (
        <Card className="space-y-3">
          <p className="text-xs text-muted">The email, letter or notes exactly as received. Staff only; never shown to anyone else. Kept until the retention date shown, to agree with the ACC.</p>
          {props.sources.length === 0 && <p className="text-sm text-muted">No original was saved.</p>}
          {props.sources.map((s) => (
            <div key={s.id}>
              <p className="text-xs text-muted">{s.file_name ? `${s.file_name} · ` : ""}saved {new Date(s.created_at).toLocaleString("en-KE")} · keep until {s.retain_until}</p>
              <pre className="mt-1 max-h-[32rem] overflow-auto whitespace-pre-wrap rounded-lg bg-paper p-3 font-mono text-xs">{s.source_text}</pre>
            </div>
          ))}
        </Card>
      )}

      {tab === "Timeline" && (
        <Card>
          <p className="text-xs text-muted">Only the entries the complainant chose to share.</p>
          <ol className="mt-3 space-y-3">
            {props.milestones.length === 0 && <li className="text-sm text-muted">No timeline entries were shared.</li>}
            {props.milestones.map((m) => (
              <li key={m.id} className="border-l-2 border-brand pl-3 text-sm">
                <p className="text-xs text-muted">{m.occurred_on} · {m.kind.replace("_", " ")} · <Badge>user stated</Badge></p>
                <p>{m.raw_text}</p>
                {m.advocate_advice_text && <p className="mt-1 rounded bg-paper p-2"><span className="font-medium">Advocate advice (as reported):</span> {m.advocate_advice_text}</p>}
              </li>
            ))}
          </ol>
        </Card>
      )}

      {tab === "Evidence" && (
        <EvidenceDesk complaintId={c.id} papers={props.papers} ledger={props.ledger} listed={pack.documents_list} canWork={mine} />
      )}

      {tab === "AI triage" && <TriagePanel complaintId={c.id} triage={triage} calibration={props.triageCalibration ?? null} busy={busy} run={run} />}

      {tab === "Similar" && <SimilarPanel complaintId={c.id} />}

      {tab === "Advocate reply" && (
        <AdvocateReplyPanel complaintId={c.id} open={["submitted", "under_review", "info_requested"].includes(c.status)} links={props.replyLinks} replies={props.replies} name={name} />
      )}

      {tab === "Notes" && <NotesPanel complaintId={c.id} events={props.events.filter((e) => e.event_type === "note")} name={name} busy={busy} run={run} />}

      {tab === "Activity" && (
        <Card>
          <ul className="space-y-2 text-sm">
            {props.events.map((e) => (
              <li key={e.id} className="border-l-2 border-line pl-3">
                <span className="text-xs text-muted">{new Date(e.created_at).toLocaleString("en-KE")} · {name(e.actor_id)}</span>
                <p>{describeEvent(e, name)}</p>
              </li>
            ))}
          </ul>
          {me.role === "supervisor" && props.views.length > 0 && (
            <>
              <p className="mt-5 text-sm font-medium">Access log</p>
              <ul className="mt-1 space-y-1 text-xs text-muted">
                {props.views.map((v) => <li key={v.id}>{new Date(v.created_at).toLocaleString("en-KE")}: {name(v.actor_id)} {v.action}</li>)}
              </ul>
            </>
          )}
        </Card>
      )}

      {tab === "Messages" && (
        <MessagesPanel
          startWith={writing ? "advocate" : "complainant"}
          complaintId={c.id}
          isSupervisor={me.role === "supervisor"}
          letters={props.letters}
          ledger={props.ledger}
          hasReply={props.replies.length > 0}
          canSend={mine}
          canRequest={mine && allowedNextStatuses(c.status, me.role).some((t) => t.to === "info_requested")}
          canLink={["submitted", "under_review", "info_requested"].includes(c.status)}
          hasAccount={!isIntake}
          advocateName={pack.advocate_details?.name ?? null}
          advocateContact={(c as { advocate_contact?: { phone?: string | null; email?: string | null } | null }).advocate_contact ?? null}
          events={props.events.filter((e) => ["info_request", "complainant_reply"].includes(e.event_type))}
          outbound={props.outbound}
          templates={INFO_TEMPLATES}
          busy={busy}
          run={run}
        />
      )}
    </div>
  );
}

function describeEvent(e: Event, name: (id: string | null) => string) {
  const p = e.payload_json as Record<string, string | null>;
  switch (e.event_type) {
    case "status_change": return `Status: ${STATUS_LABELS[p.from as ComplaintStatus] ?? p.from} → ${STATUS_LABELS[p.to as ComplaintStatus] ?? p.to}${p.note ? `. Note: ${p.note}` : ""}`;
    case "assignment": return `Assigned to ${name(p.to)}`;
    case "info_request": return `Information requested: ${p.note}`;
    case "complainant_reply": return `Complainant replied: ${p.text}`;
    case "ai_override": return `AI triage overridden: ${p.from_category} → ${p.to_category}. Reason: ${p.reason}`;
    case "note": return `Note: ${p.text}`;
    default: return e.event_type;
  }
}

function StatusActions({ complaintId, from, transitions, busy, run }: { complaintId: string; from: ComplaintStatus; transitions: { to: ComplaintStatus; requiresNote?: boolean }[]; busy: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const [target, setTarget] = useState<ComplaintStatus | null>(null);
  const [note, setNote] = useState("");
  if (transitions.length === 0) return null;
  const t = transitions.find((x) => x.to === target);
  return (
    <Card className="p-4 sm:p-5">
      <div className="flex flex-wrap items-center gap-2">
        <span className="mr-1 font-medium">Move the case to</span>
        {transitions.map((x) => (
          <Button key={x.to} size="sm" variant={target === x.to ? "primary" : "secondary"} onClick={() => (x.requiresNote ? setTarget(x.to) : run(() => api(`/api/complaints/${complaintId}/status`, { method: "PATCH", json: { to: x.to } })))} disabled={busy}>
            {isReturn(from, x.to) ? "Send back to the officer" : STATUS_LABELS[x.to]}
          </Button>
        ))}
      </div>
      {t && (
        <div className="mt-3 space-y-2">
          <Label hint={isReturn(from, t.to) ? "Required. Only ACC staff see this. The complainant sees that the complaint is under review again." : "Required. The complainant can see this note on their status page. Use Notes for anything internal."}>{isReturn(from, t.to) ? "What still needs to be done (staff only)" : t.to === "resolved" || t.to === "referred" ? "Outcome note (visible to the complainant)" : "Reason (visible to the complainant)"}</Label>
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} />
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || !note.trim()} onClick={() => run(async () => { await api(`/api/complaints/${complaintId}/status`, { method: "PATCH", json: { to: t.to, note } }); setTarget(null); setNote(""); })}>Confirm</Button>
            <Button size="sm" variant="secondary" onClick={() => setTarget(null)}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

/** How the AI's runs voted on the category, and how often that level was right on the test set. */
function VoteNote({ triage, calibration }: { triage: Triage; calibration: TriageCalibration | null }) {
  const v = triage.category_votes;
  if (!v || triage.category_agreement == null) return null;
  const answered = Number(v._answered ?? 0);
  const agree = Number(v[triage.suggested_category] ?? 0);
  if (!answered) return null;
  const level = voteLevel(agree, answered);
  const measured = calibration?.[level];
  return (
    <div className="mt-1 text-xs text-muted">
      <p>
        Confidence <span className="font-medium capitalize text-ink">{level}</span>: {agree} of {answered} AI runs chose this
        {answered < Number(v._requested ?? answered) ? ` (${Number(v._requested) - answered} did not answer)` : ""}.
      </p>
      <p>{measured && measured.n ? `On the test complaints, ${level} confidence was right ${measured.k} of ${measured.n} times.` : "Not yet measured on the test complaints."}</p>
    </div>
  );
}

function TriagePanel({ complaintId, triage, calibration, busy, run }: { complaintId: string; triage: Triage | null; calibration: TriageCalibration | null; busy: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const [overriding, setOverriding] = useState(false);
  const [cat, setCat] = useState(triage?.suggested_category ?? COMPLAINT_CATEGORIES[0]);
  const [urg, setUrg] = useState(triage?.urgency ?? "medium");
  const [reason, setReason] = useState("");

  if (!triage) {
    return (
      <Card className="space-y-3">
        <Spinner label="Triage is being prepared, or did not complete." />
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api(`/api/complaints/${complaintId}/triage`, { method: "POST", wait: "Reading the complaint" }))}>Run triage now</Button>
      </Card>
    );
  }
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <Badge tone="accent">Suggestion for human review</Badge>
        {triage.officer_overrode && <Badge tone="warn">Overridden by officer</Badge>}
        <span className="ml-auto text-xs text-muted">{triage.model_used} · {new Date(triage.created_at).toLocaleString("en-KE")}</span>
      </div>
      {triage.model_used?.startsWith("fallback") && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-warn-soft p-3 text-sm ring-1 ring-warn/30">
          <span>The AI was unavailable, so this is the word-model fallback (category only; no legal provisions). Its accuracy is on the scorecard.</span>
          <Button size="sm" variant="secondary" disabled={busy} onClick={() => run(() => api(`/api/complaints/${complaintId}/triage`, { method: "POST", wait: "Reading the complaint" }))}>Re-run AI triage</Button>
        </div>
      )}
      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-lg bg-paper p-3"><p className="text-xs text-muted">Suggested category</p><p className="font-medium">{triage.suggested_category}</p><VoteNote triage={triage} calibration={calibration} /></div>
        <div className="rounded-lg bg-paper p-3">
          <p className="text-xs text-muted">Completeness</p>
          <p className="font-medium">{triage.completeness_score}%</p>
          <div className="mt-1 h-1.5 rounded-full bg-line"><div className="h-1.5 rounded-full bg-brand" style={{ width: `${triage.completeness_score}%` }} /></div>
        </div>
        <div className="rounded-lg bg-paper p-3"><p className="text-xs text-muted">Urgency</p><p className="font-medium capitalize">{triage.urgency}</p><p className="text-xs text-muted">{triage.urgency_reason}</p></div>
      </div>
      <div><p className="text-sm font-medium">Rationale</p><p className="text-sm">{triage.rationale}</p></div>
      {triage.missing_items_json.length > 0 && (
        <div><p className="text-sm font-medium">Missing items</p><ul className="list-disc pl-5 text-sm">{triage.missing_items_json.map((m, i) => <li key={i}>{m}</li>)}</ul></div>
      )}
      <div>
        <p className="text-sm font-medium">Relevant provisions</p>
        {triage.relevant_provisions_json.length === 0 ? (
          <p className="text-sm text-muted">No provision was supported by a source in the knowledge base.</p>
        ) : (
          <ul className="list-disc pl-5 text-sm">{triage.relevant_provisions_json.map((p, i) => <li key={i}><strong>{p.provision}</strong> [{p.source_id}]: {p.why_relevant}</li>)}</ul>
        )}
      </div>
      <Citations items={triage.citations_json} />

      {!triage.officer_overrode && !overriding && (
        <div className="flex gap-2 border-t border-line pt-4">
          <Button size="sm" disabled={busy} onClick={() => run(() => api(`/api/complaints/${complaintId}/override`, { method: "POST", json: { action: "accept", triage_id: triage.id } }))}>Accept suggestion</Button>
          <Button size="sm" variant="secondary" onClick={() => setOverriding(true)}>Override</Button>
        </div>
      )}
      {overriding && (
        <div className="space-y-3 border-t border-line pt-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div><Label>Category</Label><Select value={cat} onChange={(e) => setCat(e.target.value)}>{COMPLAINT_CATEGORIES.map((x) => <option key={x}>{x}</option>)}</Select></div>
            <div><Label>Urgency</Label><Select value={urg} onChange={(e) => setUrg(e.target.value as Triage["urgency"])}><option>low</option><option>medium</option><option>high</option></Select></div>
          </div>
          <div><Label hint="Required. Stored in the activity log.">Reason for override</Label><Textarea value={reason} onChange={(e) => setReason(e.target.value)} /></div>
          <div className="flex gap-2">
            <Button size="sm" disabled={busy || reason.trim().length < 5} onClick={() => run(async () => { await api(`/api/complaints/${complaintId}/override`, { method: "POST", json: { action: "override", triage_id: triage.id, category: cat, urgency: urg, reason } }); setOverriding(false); })}>Save override</Button>
            <Button size="sm" variant="secondary" onClick={() => setOverriding(false)}>Cancel</Button>
          </div>
        </div>
      )}
    </Card>
  );
}

function NotesPanel({ complaintId, events, name, busy, run }: { complaintId: string; events: Event[]; name: (id: string | null) => string; busy: boolean; run: (fn: () => Promise<unknown>) => void }) {
  const [text, setText] = useState("");
  return (
    <Card className="space-y-3">
      <p className="text-xs text-muted">Private to ACC staff. Never shown to the complainant.</p>
      <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Add a note" />
      <Button size="sm" disabled={busy || !text.trim()} onClick={() => run(async () => { await api(`/api/complaints/${complaintId}/notes`, { method: "POST", json: { text } }); setText(""); })}>Add note</Button>
      <ul className="space-y-2 text-sm">
        {events.map((e) => (
          <li key={e.id} className="rounded-lg bg-paper p-2">
            <p className="text-xs text-muted">{name(e.actor_id)} · {new Date(e.created_at).toLocaleString("en-KE")}</p>
            <p>{String(e.payload_json.text)}</p>
          </li>
        ))}
      </ul>
    </Card>
  );
}

