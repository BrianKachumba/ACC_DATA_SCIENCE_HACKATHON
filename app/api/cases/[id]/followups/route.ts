// POST: Pipeline B, up to three AI follow-up questions after the stage form (Spec 9.6).
import { NextResponse } from "next/server";
import { handleError, loadOwnedCase, requireApiRole } from "@/lib/api";
import { enforceRateLimit, AiFailure } from "@/lib/ai/client";
import { runFollowups } from "@/lib/ai/pipelines";
import { loadCaseContext } from "@/lib/db/case-context";

export async function POST(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    await enforceRateLimit(user.id);
    const ctx = await loadCaseContext(supabase, c, profile.preferred_language);
    try {
      const res = await runFollowups(user.id, ctx);
      return NextResponse.json({ questions: res.data.questions });
    } catch (e) {
      if (e instanceof AiFailure) return NextResponse.json({ questions: [] });
      throw e;
    }
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
