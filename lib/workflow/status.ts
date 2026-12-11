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
