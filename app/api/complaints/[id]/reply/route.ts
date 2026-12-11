// POST (complainant): reply to an ACC request for more information. Moves the complaint
// back to under_review automatically (Spec 11.4).
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { findTransition } from "@/lib/workflow/status";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["complainant"]);
    const { text } = await parseBody(req, z.object({ text: z.string().trim().min(2).max(5000) }));

    const { data: c } = await supabase.from("complaints").select("id, status, complainant_id").eq("id", id).single();
    if (!c || c.complainant_id !== user.id) throw new ApiError(404, "Complaint not found.");
    if (!findTransition(c.status, "under_review", "complainant_reply")) {
      throw new ApiError(409, "The ACC has not requested information on this complaint.");
    }
    // System write (the complainant cannot change status under RLS once submitted).
    const admin = createAdminClient();
    await admin.from("complaint_events").insert([
      { complaint_id: c.id, actor_id: user.id, event_type: "complainant_reply", payload_json: { text } },
      { complaint_id: c.id, actor_id: user.id, event_type: "status_change", payload_json: { from: c.status, to: "under_review", note: "Complainant replied" } },
    ] as never);
    await admin.from("complaints").update({ status: "under_review" } as never).eq("id", c.id);
    await writeAudit(req, user.id, "complainant_reply", "complaint", c.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
