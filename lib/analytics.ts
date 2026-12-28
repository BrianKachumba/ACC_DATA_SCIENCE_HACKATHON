// Supervisor analytics (Spec 11.7): pure aggregation over complaints + triage rows.
import { isOverdue, nairobiDay } from "@/lib/config/acc";
import { normaliseLsk } from "@/lib/lsk";
import { supervisorWarnings } from "@/lib/warnings";

/** Advocates are listed only when at least this many complaints name the same LSK number. */
export const REPEAT_ADVOCATE_MIN = 2;

export type ComplaintRow = {
  id: string;
  category: string | null;
  status: string;
  submitted_at: string | null;
  due_date: string | null;
  clock_paused_at?: string | null;
  intake_channel?: string | null;
  received_at?: string | null;
  structured_json: { complainant_details?: { county?: string | null }; advocate_details?: { lsk_number?: string | null; name?: string | null } } | null;
};
export type EventRow = { complaint_id: string; actor_id: string | null; event_type: string; created_at: string };
export type TriageRow = { complaint_id: string; completeness_score: number };

const count = <T,>(xs: T[], key: (x: T) => string) =>
  Object.entries(xs.reduce<Record<string, number>>((a, x) => ((a[key(x)] = (a[key(x)] ?? 0) + 1), a), {}))
    .map(([name, value]) => ({ name, value }))
    .sort((a, b) => b.value - a.value);

export function computeAnalytics(
  complaints: ComplaintRow[],
  events: EventRow[],
  triage: TriageRow[],
  staffIds: Set<string>,
  today = new Date(),
) {
  const filed = complaints.filter((c) => c.status !== "draft" && c.submitted_at);
  const days = (c: ComplaintRow) => Math.floor((today.getTime() - new Date(c.submitted_at!).getTime()) / 86_400_000);
  const open = filed.filter((c) => !["resolved", "referred", "closed"].includes(c.status));

  // Average days from submission to the first staff action.
  const firstAction = new Map<string, number>();
  for (const e of events) {
    if (!e.actor_id || !staffIds.has(e.actor_id)) continue;
    const t = new Date(e.created_at).getTime();
    if (!firstAction.has(e.complaint_id) || t < firstAction.get(e.complaint_id)!) firstAction.set(e.complaint_id, t);
  }
  const deltas = filed
    .filter((c) => firstAction.has(c.id))
    .map((c) => (firstAction.get(c.id)! - new Date(c.submitted_at!).getTime()) / 86_400_000);

  // Latest triage per complaint.
  const latestScore = new Map<string, number>();
  for (const t of triage) latestScore.set(t.complaint_id, t.completeness_score);
  const buckets = ["0-20", "21-40", "41-60", "61-80", "81-100"];
  const completeness = buckets.map((name, i) => ({
    name,
    value: [...latestScore.values()].filter((s) => (i === 0 ? s <= 20 : s > i * 20 && s <= (i + 1) * 20)).length,
  }));

  // Complaints received per advocate (LSK number). Allegations, not findings.
  // Only well-formed LSK numbers count, so a typo or a guessed number cannot attach complaints to someone.
  const byAdvocate = count(
    filed.filter((c) => normaliseLsk(c.structured_json?.advocate_details?.lsk_number)),
    (c) => normaliseLsk(c.structured_json!.advocate_details!.lsk_number)!,
  ).filter((r) => r.value >= REPEAT_ADVOCATE_MIN);

  // Officer intake: days from the ACC receiving an email or letter to it being registered.
  const intake = filed.filter((c) => c.intake_channel && c.intake_channel !== "portal" && c.received_at);
  const regDays = intake.map((c) => Math.max(0, (new Date(c.submitted_at!).getTime() - new Date(c.received_at!).getTime()) / 86_400_000));

  return {
    total: filed.length,
    open: open.length,
    overdue: open.filter((c) => isOverdue(c, today)).length,
    byCategory: count(filed, (c) => c.category ?? "Uncategorised"),
    byStatus: count(filed, (c) => c.status),
    byCounty: count(filed, (c) => c.structured_json?.complainant_details?.county || "Not given"),
    perMonth: count(filed, (c) => nairobiDay(c.submitted_at!).slice(0, 7)).sort((a, b) => a.name.localeCompare(b.name)),
    ageing: [
      { name: "0-30 days", value: open.filter((c) => days(c) <= 30).length },
      { name: "31-60 days", value: open.filter((c) => days(c) > 30 && days(c) <= 60).length },
      { name: "61+ days", value: open.filter((c) => days(c) > 60).length },
    ],
    avgDaysToFirstAction: deltas.length ? Math.round((deltas.reduce((a, b) => a + b, 0) / deltas.length) * 10) / 10 : null,
    completeness,
    repeatAdvocates: byAdvocate,
    warnings: supervisorWarnings(filed, today),
    byChannel: count(filed, (c) => CHANNEL_LABELS[c.intake_channel ?? "portal"] ?? "Portal"),
    avgDaysReceiptToRegistration: regDays.length ? Math.round((regDays.reduce((a, b) => a + b, 0) / regDays.length) * 10) / 10 : null,
  };
}

export const CHANNEL_LABELS: Record<string, string> = {
  portal: "Portal",
  email: "Email",
  letter: "Letter",
  walk_in: "Walk-in",
  phone: "Phone",
};
