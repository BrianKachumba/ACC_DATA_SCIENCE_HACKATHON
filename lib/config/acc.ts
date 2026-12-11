// Typed access to config/acc.json (ACC timelines and categories live in config, not code).
import acc from "@/config/acc.json";

export const ACC_CONFIG = acc;
export const COMPLAINT_CATEGORIES = acc.categories as [string, ...string[]];
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export function dueDateFrom(submitted: Date, days = acc.complaintDueDays): string {
  const d = new Date(submitted);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

const CLOSED_STATES = new Set(["resolved", "referred", "closed"]);

export function isOverdue(c: { due_date: string | null; status: string }, today = new Date()): boolean {
  if (!c.due_date || CLOSED_STATES.has(c.status) || c.status === "draft") return false;
  return today.toISOString().slice(0, 10) > c.due_date;
}
