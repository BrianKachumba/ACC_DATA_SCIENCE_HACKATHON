// 11.3 Complaint detail. Staff see the pack, ONLY shared milestones (RLS), triage, notes,
// activity and messages. Every view is written to the audit log.
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { createHash } from "crypto";
import { requirePageRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/db/admin";
import ComplaintDetail, { type OutboundRow } from "./ComplaintDetail";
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
    />
  );
}
