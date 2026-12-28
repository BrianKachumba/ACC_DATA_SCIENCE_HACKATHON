// Supervisor warnings: several complaints of the same kind naming one advocate in a short time.
// Worded as complaints RECEIVED, never as a finding: the ACC has not decided any of them.
import { ACC_CONFIG, nairobiDay } from "@/lib/config/acc";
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
  /** Poisson test against an even spread over all practising advocates (see poissonTail). */
  stats: { expected: number; pValue: number; adjustedP: number; unusual: boolean };
};

/**
 * P(X >= k) for X ~ Poisson(lambda), computed as 1 - P(X <= k - 1) with a stable series.
 * Under the null that complaints fall evenly and at random across all practising advocates, this
 * is how surprising it is that one advocate is named k or more times in the window.
 */
export function poissonTail(k: number, lambda: number): number {
  if (k <= 0) return 1;
  if (lambda <= 0) return 0;
  // For tiny lambda the upper tail is dominated by its first term; sum terms upward to stay accurate.
  let term = Math.exp(-lambda);
  for (let i = 1; i <= k; i++) term *= lambda / i;
  let sum = 0;
  for (let i = k; i < k + 200; i++) {
    sum += term;
    term *= lambda / (i + 1);
    if (term < sum * 1e-16) break;
  }
  return Math.min(1, sum);
}

/**
 * The test for one advocate: expected count = complaints in the window / practising advocates;
 * p-value = P(X >= count); Bonferroni-adjusted over every practising advocate (we in effect look at
 * all of them), so "unusual" means adjusted p < 0.05. Equal exposure is assumed: an advocate with
 * many more clients is expected to be named more often, which this test cannot see.
 */
export function repeatTest(count: number, complaintsInWindow: number, advocates: number) {
  const expected = complaintsInWindow / Math.max(1, advocates);
  const pValue = poissonTail(count, expected);
  const adjustedP = Math.min(1, pValue * advocates);
  return { expected, pValue, adjustedP, unusual: adjustedP < 0.05 };
}

const DAY = 86_400_000;

/**
 * One warning per advocate (matched by a well-formed LSK number) named in at least minComplaints
 * complaints received within windowDays. A typo or a shared name cannot link complaints.
 */
export function supervisorWarnings(
  rows: WarningInput[],
  today = new Date(),
  opts: { windowDays: number; minComplaints: number; practisingAdvocates?: number } = ACC_CONFIG.supervisorWarnings,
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
  const inWindow = [...groups.values()].reduce((a, l) => a + l.length, 0);
  const advocates = opts.practisingAdvocates ?? 20000;
  const out: SupervisorWarning[] = [];
  for (const [lsk, list] of groups) {
    if (list.length < opts.minComplaints) continue;
    const dates = list.map((r) => nairobiDay((r.received_at ?? r.submitted_at)!)).sort();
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
      stats: repeatTest(list.length, inWindow, advocates),
    });
  }
  return out.sort((a, b) => b.count - a.count || b.last.localeCompare(a.last));
}

/** One neutral sentence for a warning: complaints received, never a finding. */
export function warningText(w: SupervisorWarning): string {
  const who = w.advocateName ? `${w.advocateName} (${w.lsk})` : w.lsk;
  if (w.categories.length === 1) return `${w.count} complaints received in the last ${w.windowDays} days about ${w.categories[0].name.toLowerCase()} name ${who}.`;
  if (!w.categories.length) return `${w.count} complaints received in the last ${w.windowDays} days name ${who}.`;
  const parts = w.categories.map((c) => `${c.count} about ${c.name.toLowerCase()}`);
  const list = parts.length > 1 ? `${parts.slice(0, -1).join(", ")} and ${parts[parts.length - 1]}` : parts[0];
  return `${w.count} complaints received in the last ${w.windowDays} days name ${who}: ${list}.`;
}
