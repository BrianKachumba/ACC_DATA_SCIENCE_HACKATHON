// POST: add a private officer note (never visible to the complainant; enforced by RLS).
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["officer", "supervisor"]);
    const { text } = await parseBody(req, z.object({ text: z.string().trim().min(1).max(4000) }));
    const { data: c } = await supabase.from("complaints").select("id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    const { error } = await supabase
      .from("complaint_events")
      .insert({ complaint_id: c.id, actor_id: user.id, event_type: "note", payload_json: { text } });
    if (error) throw error;
    await writeAudit(req, user.id, "note_added", "complaint", c.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
