import "server-only";
import type { createClient } from "@/lib/db/server";
import { computeAnalytics, type ComplaintRow, type EventRow, type TriageRow } from "@/lib/analytics";

export async function loadAnalytics(supabase: Awaited<ReturnType<typeof createClient>>) {
  const [{ data: complaints }, { data: events }, { data: triage }, { data: staff }] = await Promise.all([
    supabase.from("complaints").select("id, category, status, submitted_at, due_date, clock_paused_at, intake_channel, received_at, structured_json").neq("status", "draft"),
    supabase.from("complaint_events").select("complaint_id, actor_id, event_type, created_at"),
    supabase.from("triage_results").select("complaint_id, completeness_score, created_at").order("created_at"),
    supabase.from("profiles").select("id").in("role", ["officer", "supervisor"]),
  ]);
  return computeAnalytics(
    (complaints ?? []) as ComplaintRow[],
    (events ?? []) as EventRow[],
    (triage ?? []) as TriageRow[],
    new Set((staff ?? []).map((s) => s.id)),
  );
}
