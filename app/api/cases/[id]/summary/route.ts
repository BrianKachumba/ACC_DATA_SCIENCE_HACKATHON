// POST: run Pipeline A and save a draft summary. PUT: save the user's edits and CONFIRM
// (Spec 9.5). Nothing downstream runs on an unconfirmed summary.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, loadOwnedCase, parseBody, requireApiRole } from "@/lib/api";
import { enforceRateLimit } from "@/lib/ai/client";
import { runSummary } from "@/lib/ai/pipelines";
import { ConfirmedSummary } from "@/lib/ai/schemas";
import { PROMPT_VERSION } from "@/lib/ai/prompts";

type Ctx = { params: Promise<{ id: string }> };

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const body = await parseBody(req, z.object({ note: z.string().max(1000).optional() }));
    await enforceRateLimit(user.id);

    const { data: intake } = await supabase
      .from("case_intake")
      .select("*")
      .eq("case_id", c.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .single();
    if (!intake) throw new ApiError(404, "Case description not found.");

    const res = await runSummary({
      userId: user.id,
      rawDescription: intake.raw_description,
      stage: c.stage,
      language: intake.language,
      metadata: {
        title: c.title,
        case_type: c.case_type,
        county: c.county,
        court_or_forum: c.court_or_forum,
        advocate_name: c.advocate_name,
      },
      regenerateNote: body.note,
    });

    const { count } = await supabase.from("case_summaries").select("id", { count: "exact", head: true }).eq("case_id", c.id);
    const { data: saved, error } = await supabase
      .from("case_summaries")
      .insert({
        case_id: c.id,
        ai_draft_json: { ...res.data, prompt_version: PROMPT_VERSION, model: res.model },
        confirmed: false,
        model_used: res.model,
        version: (count ?? 0) + 1,
      })
      .select("id")
      .single();
    if (error || !saved) throw error ?? new Error("summary insert failed");

    return NextResponse.json({ summaryId: saved.id, summary: res.data });
  } catch (e) {
    return handleError(e);
  }
}

export async function PUT(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const body = await parseBody(req, z.object({ summaryId: z.string().uuid(), edited: ConfirmedSummary }));

    const { data: s } = await supabase.from("case_summaries").select("id, case_id").eq("id", body.summaryId).single();
    if (!s || s.case_id !== c.id) throw new ApiError(404, "Summary not found.");

    const { error } = await supabase
      .from("case_summaries")
      .update({ user_edited_text: body.edited, confirmed: true, confirmed_at: new Date().toISOString() })
      .eq("id", s.id);
    if (error) throw error;

    const { error: e2 } = await supabase
      .from("cases")
      .update({ confirmed_summary_id: s.id, status: "active" })
      .eq("id", c.id);
    if (e2) throw e2;

    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
