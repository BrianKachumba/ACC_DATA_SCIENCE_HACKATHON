// ACC staff: printable complaint pack for the file. RLS limits staff to submitted complaints
// and shared milestones. Printing is recorded in the audit log.
import { notFound } from "next/navigation";
import { requirePageRole } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/db/admin";
import ComplaintPrint from "@/components/ComplaintPrint";
import type { ComplaintPack } from "@/lib/ai/schemas";

export default async function AccPrintComplaintPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const { supabase, user } = await requirePageRole(["officer", "supervisor"]);
  const { data: complaint } = await supabase
    .from("complaints")
    .select("id, reference_number, status, submitted_at, structured_json, shared_milestone_ids, receipt_hash")
    .eq("id", id)
    .single();
  if (!complaint) notFound();
  const ids = (complaint.shared_milestone_ids ?? []) as string[];
  const { data: milestones } = ids.length
    ? await supabase.from("milestones").select("id, occurred_on, kind, raw_text, advocate_advice_text").in("id", ids).order("occurred_on")
    : { data: [] };
  await createAdminClient().from("audit_log").insert({ actor_id: user.id, action: "printed", object_type: "complaint", object_id: id } as never);
  return (
    <ComplaintPrint
      receiptHash={(complaint as { receipt_hash?: string | null }).receipt_hash ?? null}
      pack={complaint.structured_json as ComplaintPack}
      reference={complaint.reference_number}
      status={complaint.status}
      submittedAt={complaint.submitted_at}
      sharedMilestones={milestones ?? []}
      audience="officer"
      backHref={`/acc/complaints/${id}`}
    />
  );
}
