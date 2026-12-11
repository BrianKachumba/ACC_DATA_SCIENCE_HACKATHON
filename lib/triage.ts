// Runs Pipeline F for a complaint and stores the result. Triage is a SUGGESTION for a
// human officer; it never changes a complaint's status.
import "server-only";
import { createAdminClient } from "@/lib/db/admin";
import { runTriage } from "@/lib/ai/pipelines";

export async function runAndSaveTriage(complaintId: string) {
  const admin = createAdminClient();
  const { data: c } = await admin.from("complaints").select("id, structured_json, category, status").eq("id", complaintId).single();
  if (!c || (c as { status: string }).status === "draft") return null;
  const complaint = c as { id: string; structured_json: Record<string, unknown>; category: string | null };

  // Send the pack without direct contact details: triage does not need them.
  const { complainant_details, ...packForAi } = complaint.structured_json as { complainant_details?: Record<string, unknown> };
  const res = await runTriage({ ...packForAi, complainant_county: complainant_details?.county ?? null }, complaint.category);

  const { data } = await admin
    .from("triage_results")
    .insert({
      complaint_id: complaint.id,
      suggested_category: res.data.category,
      completeness_score: res.data.completeness_score,
      urgency: res.data.urgency,
      urgency_reason: res.data.urgency_reason,
      missing_items_json: res.data.missing_items,
      relevant_provisions_json: res.data.relevant_provisions,
      citations_json: res.citations,
      rationale: res.data.rationale,
      model_used: res.model,
    } as never)
    .select("*")
    .single();
  return data;
}
