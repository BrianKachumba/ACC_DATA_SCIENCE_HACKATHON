// ALL AI output shapes live here (Spec Section 10.5). Every AI response is validated
// against one of these Zod schemas before it is saved or shown.
import { z } from "zod";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";

export const Confidence = z.enum(["high", "medium", "low"]);

/** What the model returns for a citation: just the source number it used. */
export const ModelCitation = z.object({ source_id: z.string().regex(/^S\d+$/) });

/** What we store and show: enriched by code from the retrieved set (never trusted from the model). */
export const Citation = z.object({
  source_id: z.string(),
  document_title: z.string(),
  section_label: z.string(),
  source_url: z.string().nullable().optional(),
  excerpt: z.string(),
});
export type Citation = z.infer<typeof Citation>;

const common = {
  confidence: Confidence,
  missing_facts: z.array(z.string()).max(10),
};
const withCitations = { ...common, citations: z.array(ModelCitation).max(10) };

// ---------- Pipeline A: intake summary ----------
export const SummaryItem = z.object({
  text: z.string().min(1),
  source: z.enum(["user_said", "assumed"]),
});
export type SummaryItem = z.infer<typeof SummaryItem>;

export const SummaryOutput = z.object({
  facts: z.array(SummaryItem),
  parties: z.array(SummaryItem),
  key_dates: z.array(SummaryItem),
  desired_outcome: z.array(SummaryItem),
  current_stage_meaning: z.string(),
  unclear_or_missing: z.array(z.string()),
  ...common,
});
export type SummaryOutput = z.infer<typeof SummaryOutput>;

/** The user-edited, confirmed version (same sections, the user's words win). */
export const ConfirmedSummary = SummaryOutput.pick({
  facts: true,
  parties: true,
  key_dates: true,
  desired_outcome: true,
  current_stage_meaning: true,
  unclear_or_missing: true,
});
export type ConfirmedSummary = z.infer<typeof ConfirmedSummary>;

// ---------- Pipeline B: follow-up questions ----------
export const FollowupsOutput = z.object({
  questions: z.array(z.string().min(5)).max(3),
});
export type FollowupsOutput = z.infer<typeof FollowupsOutput>;

// ---------- Pipeline C: advice check ----------
export const AdviceCheckOutput = z.object({
  meaning: z.string(),
  short_term_effects: z.array(z.string()).min(1),
  long_term_effects: z.array(z.string()).min(1),
  who_may_benefit: z
    .array(
      z.object({
        party: z.enum(["you", "the other side", "neither", "depends"]),
        reasoning: z.string(),
      }),
    )
    .min(1),
  other_options: z
    .array(
      z.object({
        option: z.string(),
        advantages: z.array(z.string()),
        risks: z.array(z.string()),
        find_out: z.array(z.string()),
      }),
    )
    .min(2)
    .max(4),
  questions_to_ask: z.array(z.string()).min(3).max(6),
  looks_standard: z.boolean(),
  ...withCitations,
});
export type AdviceCheckOutput = z.infer<typeof AdviceCheckOutput>;

// ---------- Pipeline D: chat ----------
export const ChatOutput = z.object({
  answer: z.string().min(1),
  ...withCitations,
});
export type ChatOutput = z.infer<typeof ChatOutput>;

// ---------- Pipeline E: complaint draft ----------
const Category = z.enum(COMPLAINT_CATEGORIES);

export const ComplaintDraftOutput = z.object({
  advocate_details: z.object({
    name: z.string().nullable(),
    lsk_number: z.string().nullable(),
    firm: z.string().nullable(),
  }),
  suggested_category: Category,
  chronology: z.array(
    z.object({
      date: z.string(),
      fact: z.string(),
      milestone_id: z.string().nullable(),
      source: z.literal("user_stated"),
    }),
  ),
  issues_raised: z.array(z.string()).min(1),
  documents_list: z.array(z.string()),
  outcome_sought: z.string(),
  missing_information: z.array(z.string()),
  ...common,
});
export type ComplaintDraftOutput = z.infer<typeof ComplaintDraftOutput>;

/** The full pack stored in complaints.structured_json after the user reviews it. */
export const ComplaintPack = ComplaintDraftOutput.omit({ confidence: true, missing_facts: true }).extend({
  complainant_details: z.object({
    name: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    county: z.string().nullable(),
  }),
  case_type: z.string().nullable(),
  /** Set when the complaint was prepared with a Huduma Centre desk officer. */
  assisted: z.object({ centre: z.string(), desk_officer: z.string() }).nullable().optional(),
});
export type ComplaintPack = z.infer<typeof ComplaintPack>;

// ---------- Pipeline F: ACC triage ----------
export const TriageOutput = z.object({
  category: Category,
  completeness_score: z.number().int().min(0).max(100),
  urgency: z.enum(["low", "medium", "high"]),
  urgency_reason: z.string(),
  missing_items: z.array(z.string()),
  relevant_provisions: z.array(
    z.object({ provision: z.string(), why_relevant: z.string(), source_id: z.string().regex(/^S\d+$/) }),
  ),
  rationale: z.string(),
  ...withCitations,
});
export type TriageOutput = z.infer<typeof TriageOutput>;
