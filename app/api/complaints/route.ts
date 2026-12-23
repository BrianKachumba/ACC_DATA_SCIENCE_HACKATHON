// POST (complainant): submit the reviewed complaint pack. The database sets the due date; this triggers
// ACC triage in the background. GET (staff): the queue with simple filters.
import { NextResponse, after } from "next/server";
import { notifyStatusBySms } from "@/lib/sms/notify";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { ComplaintPack } from "@/lib/ai/schemas";
import { createAdminClient } from "@/lib/db/admin";
import { runAndSaveTriage } from "@/lib/triage";
import { embedWithBackfill } from "@/lib/similar";

const SubmitBody = z.object({
  complaint_id: z.string().uuid(),
  pack: ComplaintPack,
  shared_milestone_ids: z.array(z.string().uuid()).max(100),
  truth_declaration: z.literal(true),
});

export async function POST(req: Request) {
  try {
    const { supabase, user } = await requireApiRole(["complainant"]);
    const body = await parseBody(req, SubmitBody);

    const { data: draft } = await supabase.from("complaints").select("*").eq("id", body.complaint_id).single();
    if (!draft || draft.complainant_id !== user.id) throw new ApiError(404, "Complaint not found.");
    if (draft.status !== "draft") throw new ApiError(409, "This complaint has already been submitted.");

    // Chronology may only reference milestones the user is sharing.
    const shared = new Set(body.shared_milestone_ids);
    const pack = {
      ...body.pack,
      chronology: body.pack.chronology.map((c) => ({ ...c, milestone_id: c.milestone_id && shared.has(c.milestone_id) ? c.milestone_id : null })),
    };

    const { data: updated, error } = await supabase
      .from("complaints")
      .update({
        structured_json: pack,
        category: pack.suggested_category,
        shared_milestone_ids: body.shared_milestone_ids,
        status: "submitted",
        // submitted_at and due_date are set by the database (migration 0006), counted from now.
      })
      .eq("id", draft.id)
      .select("id, reference_number")
      .single();
    if (error || !updated) throw error ?? new Error("submit failed");

    await createAdminClient()
      .from("complaint_events")
      .insert({ complaint_id: updated.id, actor_id: user.id, event_type: "status_change", payload_json: { from: "draft", to: "submitted" } } as never);
    await writeAudit(req, user.id, "complaint_submitted", "complaint", updated.id);

    // Pipeline F runs after the response so the user is not kept waiting.
    after(async () => {
      try {
        await runAndSaveTriage(updated.id);
      } catch (e) {
        console.error("triage failed", e);
      }
      try {
        await embedWithBackfill(updated.id, 10); // for similar-complaint detection
      } catch (e) {
        console.error("complaint embedding failed", e);
      }
      try {
        await notifyStatusBySms(updated.id, "submitted");
      } catch (e) {
        console.error("sms failed", e);
      }
    });

    return NextResponse.json({ complaintId: updated.id, reference: updated.reference_number });
  } catch (e) {
    return handleError(e);
  }
}

export async function GET(req: Request) {
  try {
    const { supabase, user } = await requireApiRole(["officer", "supervisor"]);
    const url = new URL(req.url);
    let q = supabase
      .from("complaints")
      .select("id, reference_number, category, status, submitted_at, due_date, assigned_officer_id, structured_json")
      .neq("status", "draft")
      .order("submitted_at", { ascending: true })
      .limit(500);
    const status = url.searchParams.get("status");
    if (status) q = q.eq("status", status);
    if (url.searchParams.get("tab") === "mine") q = q.eq("assigned_officer_id", user.id);
    if (url.searchParams.get("tab") === "unassigned") q = q.is("assigned_officer_id", null);
    const { data, error } = await q;
    if (error) throw error;
    return NextResponse.json({ complaints: data });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
