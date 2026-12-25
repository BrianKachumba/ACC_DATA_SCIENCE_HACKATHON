import "server-only";
import type { createClient } from "@/lib/db/server";
import { computeAnalytics, type ComplaintRow, type EventRow, type TriageRow } from "@/lib/analytics";
import { findThemes, type ThemeInput } from "@/lib/themes";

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

/** Emerging issues over the most recent 500 filed complaints (lib/themes.ts). */
export async function loadThemes(supabase: Awaited<ReturnType<typeof createClient>>) {
  const { data } = await supabase
    .from("complaints")
    .select("id, reference_number, category, submitted_at, received_at, structured_json, embedding")
    .neq("status", "draft")
    .order("submitted_at", { ascending: false })
    .limit(500);
  const rows = (data ?? []) as (ThemeInput & { embedding: string | number[] | null })[];
  const vectors = new Map<string, number[]>();
  for (const r of rows) {
    const e = typeof r.embedding === "string" ? (JSON.parse(r.embedding) as number[]) : r.embedding;
    if (Array.isArray(e) && e.length) vectors.set(r.id, e);
  }
  return findThemes(rows, new Date(), { minK: 3, vectors });
}
