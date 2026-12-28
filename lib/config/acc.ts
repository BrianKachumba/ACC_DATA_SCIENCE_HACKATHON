// Typed access to config/acc.json (ACC timelines and categories live in config, not code).
import acc from "@/config/acc.json";

/** accLogo: a path such as "/acc-logo.png", once the ACC has given permission. Null shows no logo. */
export const ACC_CONFIG = acc as Omit<typeof acc, "accLogo"> & { accLogo: string | null };
export const COMPLAINT_CATEGORIES = acc.categories as [string, ...string[]];
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

/**
 * The calendar day in Kenya (YYYY-MM-DD). Databases and servers keep UTC, which is three hours
 * behind, so cutting the date out of a timestamp gives yesterday for anything before 3 a.m. A plain
 * date is returned as it is.
 */
export function nairobiDay(x: Date | string = new Date()): string {
  if (typeof x === "string" && /^\d{4}-\d{2}-\d{2}$/.test(x)) return x;
  return new Date(new Date(x).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
}

/** 2026-11-03 inside a sentence becomes 3 Nov 2026. For showing text only: stored text keeps its form. */
export const readableDates = (t: string) =>
  t.replace(/\b\d{4}-\d{2}-\d{2}\b/g, (d) => (Number.isNaN(Date.parse(d)) ? d : new Date(`${d}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" })));

export function dueDateFrom(submitted: Date, days = acc.complaintDueDays): string {
  const d = new Date(`${nairobiDay(submitted)}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const CLOSED_STATES = new Set(["resolved", "referred", "closed"]);

type DueFields = { due_date: string | null; status: string; clock_paused_at?: string | null };

const dayDiff = (a: string, b: string) => Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000);

/** Whole days the clock has been paused so far (0 when it is running). Same rule as migration 0007. */
export function pausedDaysSoFar(c: DueFields, today = new Date()): number {
  if (!ACC_CONFIG.pauseClockWhileInfoRequested || c.status !== "info_requested" || !c.clock_paused_at) return 0;
  return Math.max(0, dayDiff(nairobiDay(today), nairobiDay(new Date(c.clock_paused_at))));
}

/** The due date counting a pause in progress: the database moves due_date on only when the pause ends. */
export function effectiveDueDate(c: DueFields, today = new Date()): string | null {
  if (!c.due_date) return null;
  const extra = pausedDaysSoFar(c, today);
  if (!extra) return c.due_date;
  const d = new Date(`${c.due_date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + extra);
  return d.toISOString().slice(0, 10);
}

/** Whole days from today (in Nairobi) to a date; negative when it has passed. */
export function daysUntil(date: string | null, today = new Date()): number | null {
  return date ? dayDiff(date, nairobiDay(today)) : null;
}

export function isPaused(c: DueFields): boolean {
  return ACC_CONFIG.pauseClockWhileInfoRequested && c.status === "info_requested" && !!c.clock_paused_at;
}

export function isOverdue(c: DueFields, today = new Date()): boolean {
  const due = effectiveDueDate(c, today);
  if (!due || CLOSED_STATES.has(c.status) || c.status === "draft") return false;
  return nairobiDay(today) > due;
}
