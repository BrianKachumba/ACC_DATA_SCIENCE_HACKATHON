// Runs Pipeline F for a complaint and stores the result. Triage is a SUGGESTION for a
// human officer; it never changes a complaint's status.
import "server-only";
import { createAdminClient } from "@/lib/db/admin";
import { runTriage } from "@/lib/ai/pipelines";
import { FALLBACK_MODEL_NAME, fallbackTriage, fallbackUrgency, packText } from "@/lib/triage-fallback";
import { urgencyWithFloor } from "@/lib/floor";

export async function runAndSaveTriage(complaintId: string) {
  const admin = createAdminClient();
  const { data: c } = await admin.from("complaints").select("id, structured_json, category, status").eq("id", complaintId).single();
  if (!c || (c as { status: string }).status === "draft") return null;
  const complaint = c as { id: string; structured_json: Record<string, unknown>; category: string | null };

  // Send the pack without direct contact details: triage does not need them.
  const { complainant_details, ...packForAi } = complaint.structured_json as { complainant_details?: Record<string, unknown> };
  let res: Awaited<ReturnType<typeof runTriage>>;
  try {
    res = await runTriage({ ...packForAi, complainant_county: complainant_details?.county ?? null }, complaint.category);
  } catch (e) {
    // AI down or free quota used up: save the word-model fallback so the complaint is never left
    // without a triage. The officer sees it is the fallback and can re-run triage later.
    console.error("AI triage failed; saving the fallback", (e as Error).message);
    const f = fallbackTriage(packForAi as Parameters<typeof fallbackTriage>[0]);
    const { data, error } = await admin
      .from("triage_results")
      .insert({
        complaint_id: complaint.id,
        suggested_category: f.category,
        completeness_score: f.completeness_score,
        urgency: f.urgency,
        urgency_reason: f.urgency_reason,
        missing_items_json: f.missing_items,
        relevant_provisions_json: [],
        citations_json: [],
        rationale: f.rationale,
        model_used: FALLBACK_MODEL_NAME,
      } as never)
      .select("*")
      .single();
    if (error) console.error("fallback triage insert failed", error.message);
    return data;
  }

  // The rule floor: time-critical words make it high whatever the AI said (lib/floor.ts).
  const urg = urgencyWithFloor(
    { urgency: res.data.urgency, reason: res.data.urgency_reason },
    fallbackUrgency(packText(packForAi as Parameters<typeof packText>[0])),
  );
  const row = {
    complaint_id: complaint.id,
    suggested_category: res.data.category,
    completeness_score: res.data.completeness_score,
    urgency: urg.urgency,
    urgency_reason: urg.reason,
    missing_items_json: res.data.missing_items,
    relevant_provisions_json: res.data.relevant_provisions,
    citations_json: res.citations,
    rationale: res.data.rationale,
    model_used: res.model,
  };
  // Consensus voting (migration 0011): how the runs voted and the share that agreed.
  const vote = { category_votes: { ...res.vote.votes, _answered: res.vote.answered, _requested: res.vote.requested }, category_agreement: res.vote.agreement };
  let { data, error } = await admin.from("triage_results").insert({ ...row, ...vote } as never).select("*").single();
  // A database without migration 0011 yet: save the triage without the vote, rather than lose it.
  if (error && /category_(votes|agreement)/.test(error.message ?? "")) {
    console.error("triage_results has no vote columns yet; apply supabase/migrations/0011_triage_votes.sql");
    ({ data, error } = await admin.from("triage_results").insert(row as never).select("*").single());
  }
  if (error) console.error("triage_results insert failed", error.message);
  return data;
}
