// The supervisor's team page: what the planner needs to know about each officer, and nothing more.
import { requirePageRole } from "@/lib/auth/roles";
import { PageHeader } from "@/components/ui";
import { nairobiToday } from "@/lib/office/load";
import TeamForms, { type Member } from "./TeamForms";

export const metadata = { title: "Team" };
export const dynamic = "force-dynamic";

export default async function TeamPage() {
  const { supabase } = await requirePageRole(["supervisor"]);
  const [{ data: people }, prof, { data: leave }, { data: conflicts }, { data: open }] = await Promise.all([
    supabase.from("profiles").select("id, full_name").eq("role", "officer").order("full_name"),
    supabase.from("staff_profiles").select("staff_id, languages, categories, max_open, senior"),
    supabase.from("staff_leave").select("id, staff_id, from_date, to_date").gte("to_date", nairobiToday()).order("from_date"),
    supabase.from("staff_conflicts").select("id, staff_id, lsk_number"),
    supabase.from("complaints").select("assigned_officer_id").in("status", ["submitted", "under_review", "info_requested", "advocate_notified"]),
  ]);
  const p = new Map(((prof.data ?? []) as { staff_id: string; languages: string[]; categories: string[]; max_open: number; senior: boolean }[]).map((x) => [x.staff_id, x]));
  const members: Member[] = ((people ?? []) as { id: string; full_name: string | null }[]).map((s) => ({
    id: s.id,
    name: s.full_name ?? "Unnamed",
    languages: p.get(s.id)?.languages ?? ["en"],
    categories: p.get(s.id)?.categories ?? [],
    max_open: p.get(s.id)?.max_open ?? 20,
    senior: p.get(s.id)?.senior ?? false,
    saved: p.has(s.id),
    open: ((open ?? []) as { assigned_officer_id: string | null }[]).filter((c) => c.assigned_officer_id === s.id).length,
    leave: ((leave ?? []) as { id: string; staff_id: string; from_date: string; to_date: string }[]).filter((l) => l.staff_id === s.id),
    conflicts: ((conflicts ?? []) as { id: string; staff_id: string; lsk_number: string }[]).filter((c) => c.staff_id === s.id),
  }));
  return (
    <>
      <PageHeader title="Team" subtitle="What each officer can take on. The planner uses only this; it holds no scores and does not rate anyone." />
      {prof.error && <p className="mb-4 rounded-lg bg-warn-soft p-3 text-sm ring-1 ring-warn/30">The team tables are not in the database yet. Apply migration 0015_staff_tools.sql in Supabase.</p>}
      <TeamForms members={members} />
    </>
  );
}
