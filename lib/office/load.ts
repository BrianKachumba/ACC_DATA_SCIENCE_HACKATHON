// Loads the whole office for the supervisor's agent. SERVER ONLY; the route has already checked
// that the caller is a supervisor. A table that does not exist yet reads as empty, so the pages
// still work before migration 0015 is applied.
import "server-only";
import { createAdminClient } from "@/lib/db/admin";
import { effectiveDueDate } from "@/lib/config/acc";
import { normaliseLsk } from "@/lib/lsk";
import { claimedAmount } from "@/lib/staff/ledger";
import { looksKiswahili } from "@/lib/staff/case-file";
import { packText } from "@/lib/triage-fallback";
import type { ComplaintPack } from "@/lib/ai/schemas";
import type { StaffMember } from "./planner";
import { applyRules, type ActiveRule, type OfficeCase, type OfficeState } from "./state";
import type { OfficeRule } from "./rules";
import { COUNTY_NAMES } from "./rules";

type Row = Record<string, unknown>;
const DAY = 86_400_000;
export const nairobiToday = () => new Date(Date.now() + 3 * 3600_000).toISOString().slice(0, 10);
const day = (x: unknown) => new Date(Date.parse(String(x)) + 3 * 3600_000).toISOString().slice(0, 10);

export async function loadOffice(): Promise<OfficeState & { ready: boolean }> {
  const db = createAdminClient();
  const today = nairobiToday();
  const [people, profiles, leave, conflicts, complaints, triage, events, replies, links, letters, rules, outbound, sources] = await Promise.all([
    db.from("profiles").select("id, full_name, role").in("role", ["officer", "supervisor"]).order("full_name"),
    db.from("staff_profiles").select("*"),
    db.from("staff_leave").select("staff_id, from_date, to_date").gte("to_date", today),
    db.from("staff_conflicts").select("staff_id, lsk_number"),
    db.from("complaints").select("id, reference_number, category, status, structured_json, assigned_officer_id, due_date, clock_paused_at, submitted_at, received_at, intake_channel, complainant_id, complainant_contact, updated_at").neq("status", "draft").order("submitted_at", { ascending: false }).limit(1000),
    db.from("triage_results").select("complaint_id, urgency, created_at").order("created_at", { ascending: false }).limit(2000),
    db.from("complaint_events").select("complaint_id, event_type, payload_json, actor_id, created_at").order("created_at", { ascending: false }).limit(5000),
    db.from("advocate_responses").select("complaint_id"),
    db.from("advocate_reply_links").select("complaint_id"),
    db.from("staff_letters").select("complaint_id").eq("status", "waiting"),
    db.from("office_rules").select("id, rule, readback").eq("active", true),
    db.from("outbound_messages").select("complaint_id, recipient").eq("recipient", "advocate").limit(5000),
    db.from("intake_sources").select("complaint_id, source_text").limit(1000),
  ]);
  const rows = (r: { data: unknown; error: unknown }) => (r.error ? [] : ((r.data ?? []) as Row[]));
  const ready = !profiles.error && !rules.error;

  const prof = new Map(rows(profiles).map((p) => [p.staff_id as string, p]));
  const staff: StaffMember[] = rows(people).map((p) => {
    const x = prof.get(p.id as string);
    return {
      id: p.id as string,
      name: String(p.full_name ?? "Unnamed"),
      role: p.role as StaffMember["role"],
      languages: (x?.languages as string[]) ?? ["en"],
      categories: (x?.categories as string[]) ?? [],
      maxOpen: Number(x?.max_open ?? 20),
      senior: Boolean(x?.senior ?? false),
      away: rows(leave).filter((l) => l.staff_id === p.id).map((l) => ({ from: String(l.from_date), to: String(l.to_date) })),
      conflicts: rows(conflicts).filter((c) => c.staff_id === p.id).map((c) => normaliseLsk(String(c.lsk_number)) ?? String(c.lsk_number)),
    };
  });

  const urgency = new Map<string, "low" | "medium" | "high">();
  for (const t of rows(triage)) if (!urgency.has(t.complaint_id as string)) urgency.set(t.complaint_id as string, t.urgency as "low");
  const byCase = new Map<string, Row[]>();
  for (const e of rows(events)) byCase.set(e.complaint_id as string, [...(byCase.get(e.complaint_id as string) ?? []), e]);
  const has = (r: { data: unknown; error: unknown }) => new Set(rows(r).map((x) => x.complaint_id as string));
  const replied = has(replies);
  const asked = new Set([...has(links), ...has(outbound)]);
  const waiting = rows(letters).reduce((m, x) => m.set(x.complaint_id as string, (m.get(x.complaint_id as string) ?? 0) + 1), new Map<string, number>());
  const langs = new Map<string, string>();
  const ids = [...new Set(rows(complaints).map((c) => c.complainant_id as string | null).filter(Boolean))] as string[];
  for (let i = 0; i < ids.length; i += 200) for (const p of rows(await db.from("profiles").select("id, preferred_language").in("id", ids.slice(i, i + 200)))) langs.set(p.id as string, String(p.preferred_language));
  const src = new Map(rows(sources).map((s) => [s.complaint_id as string, String(s.source_text)]));

  const cases: OfficeCase[] = rows(complaints).map((c) => {
    const id = c.id as string;
    const pack = (c.structured_json ?? {}) as ComplaintPack;
    const status = String(c.status);
    const open = !["resolved", "referred", "closed"].includes(status);
    const ev = byCase.get(id) ?? []; // newest first
    const received = day(c.received_at ?? c.submitted_at);
    const outcome = ev.find((e) => e.event_type === "status_change" && ["resolved", "referred"].includes(String((e.payload_json as Row).to)));
    const due = effectiveDueDate({ due_date: c.due_date as string | null, status, clock_paused_at: c.clock_paused_at as string | null });
    const last = ev[0]?.created_at ?? c.submitted_at;
    const county = pack.complainant_details?.county ?? null;
    return {
      id,
      reference: String(c.reference_number ?? ""),
      category: (c.category as string | null) ?? null,
      urgency: urgency.get(id) ?? "medium",
      due,
      status,
      language: (c.complainant_id ? langs.get(c.complainant_id as string) === "sw" : looksKiswahili(src.get(id) ?? "")) ? "sw" : "en",
      lsk: normaliseLsk(pack.advocate_details?.lsk_number),
      assigned: (c.assigned_officer_id as string | null) ?? null,
      needsSenior: false,
      open,
      // Typed by the complainant, so only a real county name is passed on.
      county: COUNTY_NAMES.find((x) => x.toLowerCase() === (county ?? "").toLowerCase().replace(/ (county|city)$/, "").trim()) ?? null,
      channel: String(c.intake_channel ?? "portal"),
      received,
      finished: open ? null : day(outcome?.created_at ?? c.updated_at),
      amount: claimedAmount(pack),
      sameAdvocate: 0,
      daysToDue: open && due ? Math.round((Date.parse(due) - Date.parse(today)) / DAY) : null,
      idleDays: Math.max(0, Math.floor((Date.now() - Date.parse(String(last))) / DAY)),
      advocateAsked: asked.has(id) || replied.has(id),
      advocateReplied: replied.has(id),
      infoOutstanding: status === "info_requested",
      outcomeNote: !!String((outcome?.payload_json as Row | undefined)?.note ?? "").trim(),
      // The status page and the text message carry the outcome note to the complainant.
      complainantTold: !!outcome && (!!c.complainant_id || !!(c.complainant_contact as Row | null)?.phone),
      lettersWaiting: waiting.get(id) ?? 0,
      text: packText(pack),
      rules: [],
      actions: [],
    };
  });
  const count = new Map<string, number>();
  for (const c of cases) if (c.lsk) count.set(c.lsk, (count.get(c.lsk) ?? 0) + 1);
  for (const c of cases) c.sameAdvocate = c.lsk ? count.get(c.lsk)! : 0;
  const active: ActiveRule[] = rows(rules).map((r) => ({ id: r.id as string, rule: r.rule as OfficeRule, readback: String(r.readback) }));
  return { today, staff, cases: applyRules(cases, active), rules: active, ready };
}
