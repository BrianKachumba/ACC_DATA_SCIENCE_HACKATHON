// 9.7 Case workspace (the main view).
import { notFound, redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth/roles";
import Workspace from "./Workspace";
import type { StageCode } from "@/lib/config/stages";

export default async function WorkspacePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requirePageRole(["complainant"]);
  const { data: c } = await supabase.from("cases").select("*").eq("id", id).single();
  if (!c) notFound();
  if (!c.confirmed_summary_id) redirect(`/cases/${id}/summary`);

  const [{ data: answers }, { data: milestones }, { data: analyses }, { data: messages }, { data: complaint }] = await Promise.all([
    supabase.from("stage_form_answers").select("stage").eq("case_id", id).eq("stage", c.stage).maybeSingle(),
    supabase.from("milestones").select("*").eq("case_id", id).order("occurred_on", { ascending: false }).order("created_at", { ascending: false }),
    supabase.from("analyses").select("*").eq("case_id", id).order("created_at", { ascending: false }),
    supabase.from("chat_messages").select("*").eq("case_id", id).order("created_at", { ascending: true }).limit(100),
    supabase.from("complaints").select("id, status, reference_number").eq("case_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle(),
  ]);
  if (!answers) redirect(`/cases/${id}/stage-form`);

  return (
    <Workspace
      caseRow={{ id: c.id, title: c.title, stage: c.stage as StageCode, case_type: c.case_type, advocate_name: c.advocate_name }}
      initialMilestones={milestones ?? []}
      initialAnalyses={analyses ?? []}
      initialMessages={messages ?? []}
      complaint={complaint ?? null}
    />
  );
}
