// PUT: save (autosave) stage form answers (Spec 9.6). Answers are validated against the
// fixed question config for the stage; unknown keys are dropped.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, loadOwnedCase, parseBody, requireApiRole } from "@/lib/api";
import { STAGES, questionsFor, UNKNOWN } from "@/lib/config/stages";

const Body = z.object({
  stage: z.enum(STAGES),
  answers: z.record(z.string(), z.union([z.string().max(5000), z.number(), z.array(z.string().max(200)).max(20), z.null()])),
  followup_answers: z.array(z.object({ question: z.string().max(500), answer: z.string().max(3000) })).max(3).optional(),
});

export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const body = await parseBody(req, Body);
    if (!c.confirmed_summary_id) throw new ApiError(409, "Please confirm your case summary first.");
    if (body.stage !== c.stage) throw new ApiError(400, "This form does not match the case stage.");

    const allowed = new Set(questionsFor(body.stage).map((q) => q.id));
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(body.answers)) if (allowed.has(k) && v !== null && v !== "") clean[k] = v;
    if (body.followup_answers) clean.followup_answers = body.followup_answers.filter((f) => f.answer.trim() && f.answer !== UNKNOWN);

    const { error } = await supabase
      .from("stage_form_answers")
      .upsert({ case_id: c.id, stage: body.stage, answers_json: clean }, { onConflict: "case_id,stage" });
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
