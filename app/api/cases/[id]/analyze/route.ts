// POST: Pipeline C, the advice check (Spec 9.7, the key feature).
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, loadOwnedCase, parseBody, requireApiRole } from "@/lib/api";
import { translate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { AiFailure, enforceRateLimit } from "@/lib/ai/client";
import { runAdviceCheck } from "@/lib/ai/pipelines";
import { PROMPT_VERSION } from "@/lib/ai/prompts";
import { loadCaseContext } from "@/lib/db/case-context";

const Body = z.object({ milestone_id: z.string().uuid() });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const body = await parseBody(req, Body);

    const { data: m } = await supabase.from("milestones").select("*").eq("id", body.milestone_id).single();
    if (!m || m.case_id !== c.id) throw new ApiError(404, "Milestone not found.");
    const advice = (m.advocate_advice_text ?? "").trim() || m.raw_text;

    await enforceRateLimit(user.id);
    const ctx = await loadCaseContext(supabase, c, profile.preferred_language);

    let res;
    try {
      res = await runAdviceCheck(user.id, ctx, advice, m.raw_text);
    } catch (e) {
      if (e instanceof AiFailure) throw new ApiError(502, translate(await getLang(profile.preferred_language), "error.analyze"));
      throw e;
    }

    const output = { ...res.data, prompt_version: PROMPT_VERSION, model: res.model, sources_found: res.sourcesFound };
    const { data: saved, error } = await supabase
      .from("analyses")
      .insert({
        case_id: c.id,
        milestone_id: m.id,
        type: "advice_check",
        output_json: output,
        citations_json: res.citations,
        confidence: res.data.confidence,
        missing_facts_json: res.data.missing_facts,
        model_used: res.model,
      })
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ analysis: saved });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
