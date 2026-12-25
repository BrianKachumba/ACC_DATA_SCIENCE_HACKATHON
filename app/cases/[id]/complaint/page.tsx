// 9.8 Prepare a complaint, and the status page once submitted.
import { notFound, redirect } from "next/navigation";
import { requirePageRole } from "@/lib/auth/roles";
import ComplaintFlow from "./ComplaintFlow";
import ComplaintStatusView from "./ComplaintStatusView";

export default async function ComplaintPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ submitted?: string }> }) {
  const { id } = await params;
  const { submitted } = await searchParams;
  const { supabase } = await requirePageRole(["complainant"]);
  const { data: c } = await supabase.from("cases").select("id, title, stage, confirmed_summary_id").eq("id", id).single();
  if (!c) notFound();
  if (!c.confirmed_summary_id) redirect(`/cases/${id}/summary`);

  const { data: complaint } = await supabase.from("complaints").select("*").eq("case_id", id).order("created_at", { ascending: false }).limit(1).maybeSingle();

  if (complaint && complaint.status !== "draft") {
    const [{ data: events }, { data: msgs }] = await Promise.all([
      supabase.from("complaint_events").select("id, event_type, payload_json, created_at").eq("complaint_id", complaint.id).order("created_at", { ascending: true }),
      // Messages the ACC sent to the complainant's page (RLS returns only those rows).
      supabase.from("outbound_messages").select("id, body, created_at").eq("complaint_id", complaint.id).eq("channel", "dashboard"),
    ]);
    const all = [
      ...(events ?? []),
      ...((msgs ?? []) as { id: string; body: string; created_at: string }[]).map((m) => ({ id: m.id, event_type: "acc_message", payload_json: { note: m.body }, created_at: m.created_at })),
    ].sort((a, b) => a.created_at.localeCompare(b.created_at));
    return <ComplaintStatusView complaint={complaint} events={all} caseId={id} caseTitle={c.title} justSubmitted={submitted === "1"} />;
  }

  const { data: milestones } = await supabase
    .from("milestones")
    .select("id, occurred_on, kind, raw_text, advocate_advice_text")
    .eq("case_id", id)
    .order("occurred_on", { ascending: true });

  return <ComplaintFlow caseId={c.id} caseTitle={c.title} stage={c.stage} milestones={milestones ?? []} draft={complaint ?? null} />;
}
