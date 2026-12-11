// GET: rule-based "Gaps worth raising with your advocate" checklist. No AI.
import { NextResponse } from "next/server";
import { handleError, loadOwnedCase, requireApiRole } from "@/lib/api";
import { runProcessCheck } from "@/lib/process-check";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const [{ data: answers }, { data: milestones }] = await Promise.all([
      supabase.from("stage_form_answers").select("stage, answers_json").eq("case_id", c.id),
      supabase.from("milestones").select("occurred_on, kind, raw_text, advocate_advice_text").eq("case_id", c.id),
    ]);
    const gaps = runProcessCheck({
      hasAdvocateName: !!c.advocate_name,
      answersByStage: Object.fromEntries((answers ?? []).map((a) => [a.stage, a.answers_json ?? {}])),
      milestones: milestones ?? [],
    });
    return NextResponse.json({ gaps });
  } catch (e) {
    return handleError(e);
  }
}
