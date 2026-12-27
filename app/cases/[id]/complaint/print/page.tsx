// Complainant: printable complaint pack (draft or submitted). RLS limits this to the owner.
import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth/roles";
import ComplaintPrint from "@/components/ComplaintPrint";
import type { ComplaintPack } from "@/lib/ai/schemas";

export default async function PrintComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase } = await requirePageRole(["complainant"]);
  const { data: complaint } = await supabase
    .from("complaints")
    .select("reference_number, status, submitted_at, structured_json, shared_milestone_ids, receipt_hash")
    .eq("case_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();
  if (!complaint) notFound();
  const ids = (complaint.shared_milestone_ids ?? []) as string[];
  const { data: milestones } = ids.length
    ? await supabase.from("milestones").select("id, occurred_on, kind, raw_text, advocate_advice_text").in("id", ids).order("occurred_on")
    : { data: [] };
  return (
    <ComplaintPrint
      receiptHash={(complaint as { receipt_hash?: string | null }).receipt_hash ?? null}
      pack={complaint.structured_json as ComplaintPack}
      reference={complaint.reference_number}
      status={complaint.status}
      submittedAt={complaint.submitted_at}
      sharedMilestones={milestones ?? []}
      audience="complainant"
      backHref={`/cases/${id}/complaint`}
    />
  );
}
