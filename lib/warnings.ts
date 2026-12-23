// Supervisor warnings: several complaints of the same kind naming one advocate in a short time.
// Worded as complaints RECEIVED, never as a finding: the ACC has not decided any of them.
import { ACC_CONFIG } from "@/lib/config/acc";
import { normaliseLsk } from "@/lib/lsk";

export type WarningInput = {
  id: string;
  category: string | null;
  status: string;
  submitted_at: string | null;
  received_at?: string | null;
  structured_json: { advocate_details?: { lsk_number?: string | null; name?: string | null } } | null;
};

export type SupervisorWarning = {
  lsk: string;
  advocateName: string | null;
  count: number;
  /** Complaints per category, most first. */
  categories: { name: string; count: number }[];
  complaintIds: string[];
  first: string;
  last: string;
  windowDays: number;
};

const DAY = 86_400_000;

/**
 * One warning per advocate (matched by a well-formed LSK number) named in at least minComplaints
 * complaints received within windowDays. A typo or a shared name cannot link complaints.
 */
export function supervisorWarnings(
  rows: WarningInput[],
  today = new Date(),
  opts: { windowDays: number; minComplaints: number } = ACC_CONFIG.supervisorWarnings,
): SupervisorWarning[] {
  const since = today.getTime() - opts.windowDays * DAY;
  const groups = new Map<string, WarningInput[]>();
  for (const r of rows) {
    if (r.status === "draft") continue;
    const lsk = normaliseLsk(r.structured_json?.advocate_details?.lsk_number);
    const when = r.received_at ?? r.submitted_at;
    if (!lsk || !when || new Date(when).getTime() < since) continue;
    groups.set(lsk, [...(groups.get(lsk) ?? []), r]);
  }
  const out: SupervisorWarning[] = [];
  for (const [lsk, list] of groups) {
    if (list.length < opts.minComplaints) continue;
    const dates = list.map((r) => (r.received_at ?? r.submitted_at)!.slice(0, 10)).sort();
    const names = list.map((r) => r.structured_json?.advocate_details?.name?.trim()).filter((n): n is string => !!n);
    const tally = (xs: string[]) =>
      [...new Set(xs)].map((name) => ({ name, count: xs.filter((x) => x === name).length })).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
    out.push({
      lsk,
      advocateName: names.length ? tally(names)[0].name : null,
      count: list.length,
      categories: tally(list.map((r) => r.category ?? "Not yet categorised")),
      complaintIds: list.map((r) => r.id),
      first: dates[0],
      last: dates[dates.length - 1],
      windowDays: opts.windowDays,
    });
  }
  return out.sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

/** One neutral sentence for a warning: complaints received, never a finding. */
export function warningText(w: SupervisorWarning): string {
  const who = w.advocateName ? `${w.advocateName} (${w.lsk})` : w.lsk;
  if (w.categories.length === 1) return `${w.count} complaints received in the last ${w.windowDays} days about ${w.categories[0].name.toLowerCase()} name ${who}.`;
  const parts = w.categories.map((c) => `${c.count} about ${c.name.toLowerCase()}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `${w.count} complaints received in the last ${w.windowDays} days name ${who}: ${list}.`;
}
