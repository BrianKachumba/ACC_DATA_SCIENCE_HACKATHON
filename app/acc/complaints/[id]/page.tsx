// 11.3 Complaint detail. Staff see the pack, ONLY shared milestones (RLS), triage, notes,
// activity and messages. Every view is written to the audit log.
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { createHash } from "crypto";
import { requirePageRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/db/admin";
import ComplaintDetail, { type OutboundRow } from "./ComplaintDetail";
import { loadCaseFile } from "@/lib/staff/case-file";
import { THEN_TEXT } from "@/lib/office/rules";
import evalsRaw from "@/evals/results.json";
import { voteCalibration, type TriageRow } from "@/lib/evals/triage";

// How often each triage confidence level was right on the held-back and real test complaints
// (/evals), so the label the officer sees comes with its measured rate. Null until it is measured.
const calibration = (() => {
  const rows = ((evalsRaw as { triage?: TriageRow[] }).triage ?? []).filter((r) => r.split === "holdout");
  const cal = voteCalibration(rows);
  return cal ? Object.fromEntries(cal.levels.map((l) => [l.level, { k: l.accuracy.k, n: l.accuracy.n }])) : null;
})();

export default async function ComplaintDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user, profile } = await requirePageRole(["officer", "supervisor"]);
  const { data: complaint } = await supabase.from("complaints").select("*").eq("id", id).single();
  if (!complaint) notFound();

  // Tamper evidence (migration 0012): is the complaint unchanged since filing, and its event chain intact?
  const integrity = await (async () => {
    const rc = complaint as { reference_number: string | null; receipt_hash?: string | null };
    if (!rc.receipt_hash || !rc.reference_number) return null;
    const [chain, rec] = await Promise.all([
      supabase.rpc("verify_complaint_chain" as never, { p_complaint: id } as never),
      supabase.rpc("verify_receipt" as never, { p_reference: rc.reference_number, p_code: rc.receipt_hash } as never),
    ]);
    if (chain.error || rec.error) return null;
    const ch = (Array.isArray(chain.data) ? chain.data[0] : chain.data) as { ok: boolean; events: number } | null;
    const r = (Array.isArray(rec.data) ? rec.data[0] : rec.data) as { unchanged: boolean } | null;
    return ch && r ? { ok: ch.ok && r.unchanged, events: ch.events, unchanged: r.unchanged, chainOk: ch.ok } : null;
  })();

  const [{ data: milestones }, { data: triage }, { data: events }, { data: staff }, { data: sources }, { data: replyLinks }, { data: replies }, { data: outbound }] = await Promise.all([
    complaint.shared_milestone_ids?.length
      ? supabase.from("milestones").select("id, occurred_on, kind, raw_text, advocate_advice_text").in("id", complaint.shared_milestone_ids).order("occurred_on")
      : Promise.resolve({ data: [] }),
    supabase.from("triage_results").select("*").eq("complaint_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    supabase.from("complaint_events").select("*").eq("complaint_id", id).order("created_at", { ascending: false }),
    supabase.from("profiles").select("id, full_name, role").in("role", ["officer", "supervisor"]),
    complaint.intake_channel && complaint.intake_channel !== "portal"
      ? supabase.from("intake_sources").select("id, source_text, file_name, created_at, retain_until").eq("complaint_id", id).order("created_at")
      : Promise.resolve({ data: [] }),
    supabase.from("advocate_reply_links").select("id, created_at, created_by, respond_by, expires_at, revoked_at, first_opened_at").eq("complaint_id", id).order("created_at", { ascending: false }),
    supabase.from("advocate_responses").select("id, link_id, responder_name, response_text, submitted_at").eq("complaint_id", id).order("submitted_at", { ascending: false }),
    supabase.from("outbound_messages").select("id, batch_id, recipient, channel, to_address, subject, body, status, provider_status, created_by, created_at").eq("complaint_id", id).order("created_at", { ascending: false }),
  ]);

  // Officer tools (migration 0015). A table that is not there yet simply reads as empty.
  const [caseFile, { data: papers }, { data: letters }, { data: brief }] = await Promise.all([
    loadCaseFile(id),
    supabase.from("complaint_documents").select("id, file_name, file_type, reading_a, reading_b, readers, agreed, check_fields, fields, corrected_fields, confirmed_at, created_at").eq("complaint_id", id).order("created_at"),
    supabase.from("staff_letters").select("id, body, verdict, reason, status, review_note, created_by, created_at").eq("complaint_id", id).neq("status", "sent").order("created_at", { ascending: false }),
    supabase.from("case_briefs").select("facts_hash, brief, dropped, made_by, model, created_at").eq("complaint_id", id).maybeSingle(),
  ]);

  // Audit: staff viewed this complaint.
  const h = await headers();
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  await createAdminClient()
    .from("audit_log")
    .insert({
      actor_id: user.id,
      action: "viewed",
      object_type: "complaint",
      object_id: id,
      ip_hash: createHash("sha256").update(ip + (process.env.AUDIT_SALT ?? "hakilens")).digest("hex").slice(0, 32),
    } as never);

  const { data: views } =
    profile.role === "supervisor"
      ? await supabase.from("audit_log").select("id, actor_id, action, created_at").eq("object_id", id).order("created_at", { ascending: false }).limit(100)
      : { data: [] };

  return (
    <ComplaintDetail
      me={{ id: user.id, role: profile.role as "officer" | "supervisor" }}
      complaint={complaint}
      integrity={integrity}
      milestones={milestones ?? []}
      triage={triage ?? null}
      triageCalibration={calibration}
      events={events ?? []}
      staff={staff ?? []}
      views={views ?? []}
      sources={sources ?? []}
      replyLinks={replyLinks ?? []}
      replies={replies ?? []}
      outbound={(outbound ?? []) as OutboundRow[]}
      papers={(papers ?? []) as never}
      letters={(letters ?? []) as never}
      brief={(brief ?? null) as never}
      ledger={caseFile?.ledger ?? []}
      factsHash={caseFile?.factsHash ?? ""}
      ruleNotes={(caseFile?.actions ?? []).map((a) => THEN_TEXT[a])}
    />
  );
}
