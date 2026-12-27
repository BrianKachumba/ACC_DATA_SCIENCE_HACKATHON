// Loads one complaint's file for the officer tools. SERVER ONLY; the caller has already checked
// that this member of staff may see the complaint.
import "server-only";
import { createHash } from "crypto";
import { createAdminClient } from "@/lib/db/admin";
import { effectiveDueDate } from "@/lib/config/acc";
import { normaliseLsk } from "@/lib/lsk";
import type { ComplaintPack } from "@/lib/ai/schemas";
import { coveredNumbers } from "@/lib/ai/legal-refs";
import { DOC_LABEL, type Reading } from "./evidence";
import { buildLedger, claimedAmount, type CaseFile, type Fact } from "./ledger";
import { ruleApplies, type OfficeRule, type RuleThen } from "@/lib/office/rules";

type Row = Record<string, unknown>;
const rows = (r: { data: unknown; error: unknown }) => (r.error ? [] : ((r.data ?? []) as Row[])); // a table that is not there yet reads as empty

export type LoadedCase = { file: CaseFile; ledger: Fact[]; factsHash: string; lawOnFile: string[]; actions: RuleThen[]; missing: string[]; advocateContact: { phone?: string | null; email?: string | null } | null };

export async function loadCaseFile(complaintId: string): Promise<LoadedCase | null> {
  const db = createAdminClient();
  const { data } = await db.from("complaints").select("*").eq("id", complaintId).neq("status", "draft").maybeSingle();
  if (!data) return null;
  const c = data as Row & { structured_json: ComplaintPack; shared_milestone_ids: string[] | null; status: string; due_date: string | null; clock_paused_at: string | null };
  const [milestones, replies, events, docs, staff, links, triage, rules] = await Promise.all([
    c.shared_milestone_ids?.length ? db.from("milestones").select("id, occurred_on, raw_text, advocate_advice_text").in("id", c.shared_milestone_ids).order("occurred_on") : Promise.resolve({ data: [], error: null }),
    db.from("advocate_responses").select("responder_name, response_text, submitted_at").eq("complaint_id", complaintId).order("submitted_at"),
    db.from("complaint_events").select("event_type, payload_json, created_at").eq("complaint_id", complaintId).order("created_at"),
    db.from("complaint_documents").select("file_name, fields").eq("complaint_id", complaintId).not("confirmed_at", "is", null),
    db.from("profiles").select("full_name").in("role", ["officer", "supervisor"]),
    db.from("advocate_reply_links").select("respond_by").eq("complaint_id", complaintId).is("revoked_at", null).order("created_at", { ascending: false }).limit(1),
    db.from("triage_results").select("urgency, missing_items_json, relevant_provisions_json, citations_json").eq("complaint_id", complaintId).order("created_at", { ascending: false }).limit(1),
    db.from("office_rules").select("rule").eq("active", true),
  ]);
  const t = rows(triage)[0] as { urgency?: string; missing_items_json?: string[]; relevant_provisions_json?: { provision: string }[]; citations_json?: { section_label: string }[] } | undefined;
  const file: CaseFile = {
    reference: String(c.reference_number ?? ""),
    category: (c.category as string | null) ?? null,
    status: c.status,
    received: ((c.received_at ?? c.submitted_at) as string | null)?.slice(0, 10) ?? null,
    due: effectiveDueDate(c),
    respondBy: (rows(links)[0]?.respond_by as string | undefined) ?? null,
    pack: c.structured_json,
    milestones: rows(milestones) as CaseFile["milestones"],
    replies: rows(replies) as CaseFile["replies"],
    events: rows(events) as CaseFile["events"],
    documents: rows(docs).map((d) => {
      const f = d.fields as Reading;
      return { label: DOC_LABEL[f.doc_type] ?? "Paper", date: f.date, amount: f.amount, payer: f.payer, payee: f.payee, ref: f.ref };
    }),
    staff: rows(staff).map((s) => String(s.full_name ?? "")).filter(Boolean),
  };
  const ledger = buildLedger(file);

  // Office rules that apply to this case (the count for the same advocate needs one more query).
  const active = rows(rules).map((r) => r.rule as OfficeRule);
  let actions: RuleThen[] = [];
  if (active.length) {
    const lsk = normaliseLsk(file.pack.advocate_details?.lsk_number);
    const same = lsk && active.some((r) => r.when?.same_advocate_at_least) ? rows(await db.from("complaints").select("structured_json").neq("status", "draft")).filter((x) => normaliseLsk((x.structured_json as ComplaintPack)?.advocate_details?.lsk_number) === lsk).length : lsk ? 1 : 0;
    const facts = {
      category: file.category, amount: claimedAmount(file.pack), county: file.pack.complainant_details?.county ?? null, urgency: t?.urgency ?? "medium", language: await complaintLanguage(complaintId, c.complainant_id as string | null),
      channel: String(c.intake_channel ?? "portal"), sameAdvocate: same, daysToDue: file.due ? Math.round((Date.parse(file.due) - Date.parse(new Date().toISOString().slice(0, 10))) / 86_400_000) : null, assigned: !!c.assigned_officer_id,
    };
    actions = [...new Set(active.filter((r) => ruleApplies(r, facts)).flatMap((r) => r.then))];
  }
  return {
    file,
    ledger,
    factsHash: createHash("sha256").update(JSON.stringify(ledger.map((f) => [f.who, f.date, f.text]))).digest("hex"),
    lawOnFile: [...coveredNumbers([...(t?.citations_json ?? []).map((x) => x.section_label), ...(t?.relevant_provisions_json ?? []).map((p) => p.provision)])],
    actions,
    missing: t?.missing_items_json ?? file.pack.missing_information ?? [],
    advocateContact: (c.advocate_contact as LoadedCase["advocateContact"]) ?? null,
  };
}

const SW = /\b(na|ya|wa|kwa|ni|wangu|yangu|wakili|pesa|nililipa|nimelipa|lakini|hajanijibu|kesi|tarehe|alisema|sijapata|mimi|yake|hakuna|bado)\b/gi;
/** Kiswahili if a good share of the words are common Kiswahili ones. */
export function looksKiswahili(text: string): boolean {
  const n = text.split(/\s+/).length;
  return n >= 5 && (text.match(SW)?.length ?? 0) / n > 0.12;
}
export async function complaintLanguage(complaintId: string, complainantId: string | null): Promise<"en" | "sw"> {
  const db = createAdminClient();
  if (complainantId) {
    const { data } = await db.from("profiles").select("preferred_language").eq("id", complainantId).maybeSingle();
    return (data as { preferred_language?: string } | null)?.preferred_language === "sw" ? "sw" : "en";
  }
  const { data } = await db.from("intake_sources").select("source_text").eq("complaint_id", complaintId).limit(1).maybeSingle();
  return looksKiswahili(String((data as { source_text?: string } | null)?.source_text ?? "")) ? "sw" : "en";
}

export const bodyHash = (t: string) => createHash("sha256").update(t.replace(/\r/g, "").trim()).digest("hex");
