// POST: accept or override the AI triage. Overriding needs a reason, is stored as an
// ai_override event and sets triage_results.officer_overrode = true (Spec 11.3).
import { NextResponse } from "next/server";
import { z } from "zod";
import { NOT_TAKEN, NOT_YOURS, canWorkCase } from "@/lib/workflow/status";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("accept"), triage_id: z.string().uuid() }),
  z.object({
    action: z.literal("override"),
    triage_id: z.string().uuid(),
    category: z.enum(COMPLAINT_CATEGORIES),
    urgency: z.enum(["low", "medium", "high"]).optional(),
    reason: z.string().trim().min(5, "Please give a reason for the override.").max(2000),
  }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    const body = await parseBody(req, Body);

    const { data: c } = await supabase.from("complaints").select("id, assigned_officer_id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    if (!canWorkCase({ id: user.id, role: profile.role }, c)) throw new ApiError(403, c.assigned_officer_id ? NOT_YOURS : NOT_TAKEN);

    const { data: t } = await supabase.from("triage_results").select("*").eq("id", body.triage_id).single();
    if (!t || t.complaint_id !== id) throw new ApiError(404, "Triage result not found.");

    if (body.action === "accept") {
      const { error } = await supabase.from("complaints").update({ category: t.suggested_category }).eq("id", id);
      if (error) throw error;
      await supabase.from("complaint_events").insert({
        complaint_id: id,
        actor_id: user.id,
        event_type: "note",
        payload_json: { text: `Accepted AI triage suggestion: ${t.suggested_category}` },
      });
      await writeAudit(req, user.id, "triage_accepted", "complaint", id);
      return NextResponse.json({ ok: true });
    }

    const { error } = await supabase.from("complaints").update({ category: body.category }).eq("id", id);
    if (error) throw error;
    const { error: e2 } = await supabase.from("triage_results").update({ officer_overrode: true }).eq("id", t.id);
    if (e2) throw e2;
    await supabase.from("complaint_events").insert({
      complaint_id: id,
      actor_id: user.id,
      event_type: "ai_override",
      payload_json: {
        from_category: t.suggested_category,
        to_category: body.category,
        from_urgency: t.urgency,
        to_urgency: body.urgency ?? t.urgency,
        reason: body.reason,
      },
    });
    await writeAudit(req, user.id, "triage_overridden", "complaint", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
