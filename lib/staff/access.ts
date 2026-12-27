// Shared opening of every officer-tool route: may this person see the case, and work on it?
import "server-only";
import { ApiError, requireApiRole } from "@/lib/api";
import { NOT_TAKEN, NOT_YOURS, canWorkCase } from "@/lib/workflow/status";

export async function openCase(id: string, opts: { work: boolean }) {
  const s = await requireApiRole(["officer", "supervisor"]);
  // Read with the person's own rights, so the database decides whether they may see it.
  const { data: c } = await s.supabase.from("complaints").select("id, status, reference_number, assigned_officer_id").eq("id", id).single();
  if (!c) throw new ApiError(404, "Complaint not found.");
  if (opts.work && !canWorkCase({ id: s.user.id, role: s.profile.role }, c)) throw new ApiError(403, c.assigned_officer_id ? NOT_YOURS : NOT_TAKEN);
  return { ...s, complaint: c };
}
