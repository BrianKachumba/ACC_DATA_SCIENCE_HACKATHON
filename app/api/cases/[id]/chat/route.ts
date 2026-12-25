// POST: Pipeline D, case chat grounded in the confirmed summary, answers, timeline and
// retrieved sources. Returns a validated JSON answer with citations.
import { screenDistress } from "@/lib/ai/distress-classifier";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, loadOwnedCase, parseBody, requireApiRole } from "@/lib/api";
import { translate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { AiFailure, enforceRateLimit } from "@/lib/ai/client";
import { runChat } from "@/lib/ai/pipelines";
import { loadCaseContext } from "@/lib/db/case-context";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const { message, safety_ack } = await parseBody(req, z.object({ message: z.string().trim().min(1).max(3000), safety_ack: z.boolean().optional() }));

    if (screenDistress(message, safety_ack)) return NextResponse.json({ safety: true });

    await enforceRateLimit(user.id);
    const ctx = await loadCaseContext(supabase, c, profile.preferred_language);
    const { data: history } = await supabase
      .from("chat_messages")
      .select("role, content")
      .eq("case_id", c.id)
      .order("created_at", { ascending: false })
      .limit(8);

    let res;
    try {
      res = await runChat(user.id, ctx, (history ?? []).reverse(), message);
    } catch (e) {
      if (e instanceof AiFailure) throw new ApiError(502, translate(await getLang(profile.preferred_language), "error.chat"));
      throw e;
    }

    const { data: rows, error } = await supabase
      .from("chat_messages")
      .insert([
        // Rows saved together must list the same fields: a missing field would be stored as NULL, not its default.
        { case_id: c.id, role: "user", content: message, citations_json: [] },
        {
          case_id: c.id,
          role: "assistant",
          content: res.data.answer,
          citations_json: { citations: res.citations, confidence: res.data.confidence, missing_facts: res.data.missing_facts },
        },
      ])
      .select("*");
    if (error) throw error;
    // The model's second check: the answer is saved and shown, then the safety notice.
    return NextResponse.json({ messages: rows, safety: res.data.safety_concern || undefined });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
