import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth/roles";
import SummaryReview from "./SummaryReview";

export default async function SummaryPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requirePageRole(["complainant"]);
  const { data: c } = await supabase.from("cases").select("id, title, confirmed_summary_id").eq("id", id).single();
  if (!c) notFound();
  const { data: latest } = await supabase
    .from("case_summaries")
    .select("id, ai_draft_json, user_edited_text, confirmed")
    .eq("case_id", id)
    .order("version", { ascending: false })
    .limit(1)
    .maybeSingle();
  return <SummaryReview caseId={c.id} caseTitle={c.title} initial={latest ?? null} alreadyConfirmed={!!c.confirmed_summary_id} />;
}
