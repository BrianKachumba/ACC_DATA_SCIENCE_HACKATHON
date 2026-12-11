// Loads everything the AI needs about one case, through the user's RLS-scoped client.
// Only a CONFIRMED summary is used; if there is none, downstream AI refuses to run.
import "server-only";
import { ApiError } from "@/lib/api";
import { ConfirmedSummary } from "@/lib/ai/schemas";
import type { CaseContext } from "@/lib/ai/pipelines";
import type { StageCode } from "@/lib/config/stages";
import type { createClient } from "@/lib/db/server";

type Supa = Awaited<ReturnType<typeof createClient>>;

export async function loadCaseContext(supabase: Supa, caseRow: Record<string, unknown>, language: "en" | "sw"): Promise<CaseContext> {
  const caseId = caseRow.id as string;
  if (!caseRow.confirmed_summary_id) {
    throw new ApiError(409, "Please confirm your case summary first.");
  }
  const [{ data: summary }, { data: answers }, { data: milestones }] = await Promise.all([
    supabase.from("case_summaries").select("*").eq("id", caseRow.confirmed_summary_id as string).single(),
    supabase.from("stage_form_answers").select("stage, answers_json").eq("case_id", caseId),
    supabase
      .from("milestones")
      .select("id, occurred_on, kind, raw_text, advocate_advice_text, transcript_confirmed")
      .eq("case_id", caseId)
      .eq("transcript_confirmed", true)
      .order("occurred_on", { ascending: false })
      .order("created_at", { ascending: false })
      .limit(50),
  ]);
  if (!summary?.confirmed) throw new ApiError(409, "Please confirm your case summary first.");
  const parsed = ConfirmedSummary.safeParse(summary.user_edited_text ?? summary.ai_draft_json);
  if (!parsed.success) throw new ApiError(500, "The saved summary could not be read.");

  return {
    caseId,
    caseType: caseRow.case_type as string,
    stage: caseRow.stage as StageCode,
    language,
    advocateName: (caseRow.advocate_name as string) ?? null,
    advocateLsk: (caseRow.advocate_lsk_number as string) ?? null,
    summary: parsed.data,
    answersByStage: Object.fromEntries((answers ?? []).map((a) => [a.stage, a.answers_json ?? {}])),
    milestones: (milestones ?? []).map((m) => ({
      id: m.id,
      occurred_on: m.occurred_on,
      kind: m.kind,
      raw_text: m.raw_text,
      advocate_advice_text: m.advocate_advice_text,
    })),
  };
}
