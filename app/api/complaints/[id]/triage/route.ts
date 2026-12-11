// POST: (re)run AI triage for a complaint. Runs automatically on submission; staff can
// re-run it if it failed or the pack changed.
import { NextResponse } from "next/server";
import { ApiError, handleError, requireApiRole, writeAudit } from "@/lib/api";
import { enforceRateLimit } from "@/lib/ai/client";
import { runAndSaveTriage } from "@/lib/triage";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["officer", "supervisor"]);
    const { data: c } = await supabase.from("complaints").select("id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    await enforceRateLimit(user.id);
    const triage = await runAndSaveTriage(c.id);
    await writeAudit(req, user.id, "triage_run", "complaint", c.id);
    return NextResponse.json({ triage });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
