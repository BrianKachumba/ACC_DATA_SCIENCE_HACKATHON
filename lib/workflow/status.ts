// Complaint status workflow (Spec Section 11.4). Only these transitions are allowed;
// everything else is blocked in code. The AI never changes a status.
import type { Role } from "@/lib/auth/roles";

export const COMPLAINT_STATUSES = [
  "draft",
  "submitted",
  "under_review",
  "info_requested",
  "advocate_notified",
  "resolved",
  "referred",
  "closed",
] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

type Actor = Role | "system" | "complainant_reply";

type Transition = { from: ComplaintStatus; to: ComplaintStatus; who: Actor[]; requiresNote?: boolean };

export const TRANSITIONS: Transition[] = [
  { from: "draft", to: "submitted", who: ["complainant"] },
  { from: "submitted", to: "under_review", who: ["officer", "supervisor"] },
  { from: "under_review", to: "info_requested", who: ["officer", "supervisor"], requiresNote: true },
  { from: "info_requested", to: "under_review", who: ["complainant_reply", "officer", "supervisor"] },
  { from: "under_review", to: "advocate_notified", who: ["officer", "supervisor"] },
  { from: "advocate_notified", to: "under_review", who: ["officer", "supervisor", "system"] },
  { from: "under_review", to: "resolved", who: ["officer", "supervisor"], requiresNote: true },
  { from: "under_review", to: "referred", who: ["officer", "supervisor"], requiresNote: true },
  { from: "resolved", to: "closed", who: ["supervisor"], requiresNote: true },
  { from: "referred", to: "closed", who: ["supervisor"], requiresNote: true },
  // A supervisor who is not satisfied sends the case back to the officer, with a reason.
  { from: "resolved", to: "under_review", who: ["supervisor"], requiresNote: true },
  { from: "referred", to: "under_review", who: ["supervisor"], requiresNote: true },
];

export function findTransition(from: string, to: string, who: Actor): Transition | null {
  return TRANSITIONS.find((t) => t.from === from && t.to === to && t.who.includes(who)) ?? null;
}

export function allowedNextStatuses(from: string, who: Actor): Transition[] {
  return TRANSITIONS.filter((t) => t.from === from && t.who.includes(who));
}

export const STATUS_LABELS: Record<ComplaintStatus, string> = {
  draft: "Draft",
  submitted: "Submitted",
  under_review: "Under review",
  info_requested: "Information requested",
  advocate_notified: "Advocate notified",
  resolved: "Resolved",
  referred: "Referred",
  closed: "Closed",
};

/** A supervisor sending a finished case back to its officer. The reason is for staff only. */
export function isReturn(from: string, to: string): boolean {
  return (from === "resolved" || from === "referred") && to === "under_review";
}

/**
 * Who may move a complaint, message the parties or change its category: the assigned officer or a
 * supervisor. Colleagues can still read it and add notes. The database enforces the same rule
 * (migration 0014).
 */
export function canWorkCase(me: { id: string; role: Role }, c: { assigned_officer_id: string | null }): boolean {
  return me.role === "supervisor" || (me.role === "officer" && c.assigned_officer_id === me.id);
}
export const NOT_YOURS = "This complaint is assigned to someone else. You can read it and add notes; a supervisor can reassign it.";
export const NOT_TAKEN = "Take this complaint first (Assign to me), then you can work on it.";
