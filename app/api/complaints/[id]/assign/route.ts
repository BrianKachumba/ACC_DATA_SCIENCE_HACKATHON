// POST: assign a complaint. Supervisors can assign anyone; an officer can only take an
// unassigned complaint for themselves.
import { NextResponse } from "next/server";
import { z } from "zod";
import { createAdminClient } from "@/lib/db/admin";
import { normaliseLsk } from "@/lib/lsk";
import { loadCaseFile } from "@/lib/staff/case-file";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    const { officer_id } = await parseBody(req, z.object({ officer_id: z.string().uuid() }));

    const { data: c } = await supabase.from("complaints").select("id, assigned_officer_id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    if (profile.role === "officer" && (officer_id !== user.id || c.assigned_officer_id)) {
      throw new ApiError(403, "Only a supervisor can assign or reassign to someone else.");
    }
    const { data: target } = await supabase.from("profiles").select("id, role").eq("id", officer_id).single();
    if (!target || !["officer", "supervisor"].includes(target.role)) throw new ApiError(400, "That person is not ACC staff.");

    // Hard limits from the team page and the office rules: the same ones the planner keeps.
    const db = createAdminClient();
    const file = await loadCaseFile(c.id);
    const { data: sp } = await db.from("staff_profiles").select("senior").eq("staff_id", officer_id).maybeSingle();
    if (file?.actions.includes("senior_only") && target.role === "officer" && !(sp as { senior?: boolean } | null)?.senior) throw new ApiError(409, "An office rule keeps this complaint for a senior officer.");
    const lsk = normaliseLsk(file?.file.pack.advocate_details?.lsk_number);
    if (lsk) {
      const { count } = await db.from("staff_conflicts").select("id", { count: "exact", head: true }).eq("staff_id", officer_id).eq("lsk_number", lsk);
      if (count) throw new ApiError(409, "This officer has a conflict of interest with the advocate in this complaint.");
    }

    const { error } = await supabase.from("complaints").update({ assigned_officer_id: officer_id }).eq("id", c.id);
    if (error) throw error;
    await supabase.from("complaint_events").insert({
      complaint_id: c.id,
      actor_id: user.id,
      event_type: "assignment",
      payload_json: { from: c.assigned_officer_id, to: officer_id },
    });
    await writeAudit(req, user.id, "assigned", "complaint", c.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
