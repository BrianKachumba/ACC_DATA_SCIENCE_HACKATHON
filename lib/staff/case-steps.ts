// Where a complaint has got to, with the date of each step. Read from the recorded events, so it can
// never say more than the record does.
import { STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";

export type StepEvent = { event_type: string; payload_json: Record<string, unknown>; created_at: string };
export type StepCase = { status: ComplaintStatus; submitted_at: string; received_at?: string | null; due_date: string | null; clock_paused_at?: string | null; paused_days?: number | null };

export const day = (iso: string) => new Date(iso).toLocaleDateString("en-KE", { day: "numeric", month: "short", timeZone: "Africa/Nairobi" });

export function caseSteps(c: StepCase, events: StepEvent[], links: { created_at: string }[], replies: { submitted_at: string }[]) {
  const oldest = [...events].sort((a, b) => a.created_at.localeCompare(b.created_at));
  const movedTo = (...to: string[]) => oldest.find((e) => e.event_type === "status_change" && to.includes(String(e.payload_json.to)))?.created_at;
  const earliest = (xs: (string | undefined)[]) => xs.filter((x): x is string => !!x).sort()[0];
  const ended = ["resolved", "referred", "closed"].includes(c.status);
  // The last time it was decided: a case sent back and decided again shows the later date.
  const outcome = ended ? [...oldest].reverse().find((e) => e.event_type === "status_change" && ["resolved", "referred"].includes(String(e.payload_json.to)))?.created_at : undefined;
  const steps = [
    { label: "Received", at: c.received_at ?? c.submitted_at, done: true },
    { label: "Under review", at: movedTo("under_review"), done: c.status !== "submitted" },
    { label: "Advocate asked", at: earliest([movedTo("advocate_notified"), ...links.map((l) => l.created_at)]), done: false },
    { label: "Advocate replied", at: earliest(replies.map((r) => r.submitted_at)), done: false },
  ].map((s) => ({ label: s.label, at: s.at ? day(s.at) : null, done: s.done || !!s.at }));
  return [...steps, { label: ended ? STATUS_LABELS[c.status] : "Outcome", at: outcome ? day(outcome) : null, done: ended }];
}
