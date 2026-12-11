// PATCH: record "helpful / not helpful" feedback on an analysis (Spec 9.7 block 9).
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody, requireApiRole } from "@/lib/api";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase } = await requireApiRole(["complainant"]);
    const body = await parseBody(req, z.object({ helpful: z.boolean() }));
    // RLS guarantees the analysis belongs to one of the user's cases.
    const { error } = await supabase.from("analyses").update({ helpful: body.helpful }).eq("id", id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
