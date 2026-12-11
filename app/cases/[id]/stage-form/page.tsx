import { notFound, redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth/roles";
import StageForm from "./StageForm";
import type { StageCode } from "@/lib/config/stages";

export default async function StageFormPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requirePageRole(["complainant"]);
  const { data: c } = await supabase.from("cases").select("id, title, stage, confirmed_summary_id").eq("id", id).single();
  if (!c) notFound();
  if (!c.confirmed_summary_id) redirect(`/cases/${id}/summary`);
  const { data: existing } = await supabase.from("stage_form_answers").select("answers_json").eq("case_id", id).eq("stage", c.stage).maybeSingle();
  return <StageForm caseId={c.id} caseTitle={c.title} stage={c.stage as StageCode} initial={(existing?.answers_json as Record<string, unknown>) ?? {}} />;
}
