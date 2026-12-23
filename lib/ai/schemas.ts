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
// safety_concern is the model's second check for distress, after the pattern screen in
// lib/ai/safety.ts: it catches indirect wording the patterns miss. It defaults to false so
// older logged answers still parse.
const SafetyConcern = z.boolean().default(false);

export const ChatOutput = z.object({
  answer: z.string().min(1),
  safety_concern: SafetyConcern,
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

/** Where a chronology fact came from: the complainant in the portal, or a complaint the ACC received. */
export const FactSource = z.enum(["user_stated", "from_email", "from_letter", "officer_noted"]);
export type FactSource = z.infer<typeof FactSource>;

/** The full pack stored in complaints.structured_json after the user (or, for intake, the officer) reviews it. */
export const ComplaintPack = ComplaintDraftOutput.omit({ confidence: true, missing_facts: true }).extend({
  chronology: z.array(
    z.object({
      date: z.string(),
      fact: z.string(),
      milestone_id: z.string().nullable(),
      source: FactSource,
    }),
  ),
  complainant_details: z.object({
    name: z.string().nullable(),
    phone: z.string().nullable(),
    email: z.string().nullable(),
    county: z.string().nullable(),
  }),
  case_type: z.string().nullable(),
  /** Set when the complaint was prepared with a Huduma Centre desk officer. */
  assisted: z.object({ centre: z.string(), desk_officer: z.string() }).nullable().optional(),
  /** Set when an ACC officer registered a complaint received by email, letter, walk-in or phone. */
  intake: z
    .object({
      channel: z.enum(["email", "letter", "walk_in", "phone"]),
      received_on: z.string(),
      officer_name: z.string().nullable(),
      read_back: z.boolean(),
      facts_verified: z.number().int().min(0),
      facts_total: z.number().int().min(0),
    })
    .nullable()
    .optional(),
});
export type ComplaintPack = z.infer<typeof ComplaintPack>;

// ---------- Pipeline G: officer intake extraction ----------
/** A value the AI extracted, with the exact words in the source that support it. */
export const Quoted = z.object({ value: z.string().min(1), quote: z.string().min(1) });
export type Quoted = z.infer<typeof Quoted>;

export const OTHER_BODY_KEYS = ["judiciary", "police", "public_corruption", "public_service"] as const;

export const IntakeExtractionOutput = z.object({
  language: z.enum(["en", "sw", "mixed"]),
  is_advocate_complaint: z.boolean(),
  enquiry_only: z.boolean(),
  multiple_complaints: z.boolean(),
  wrong_body: z.enum(OTHER_BODY_KEYS).nullable(),
  complainant_name: Quoted.nullable(),
  complainant_county: Quoted.nullable(),
  advocate_name: Quoted.nullable(),
  advocate_lsk_number: Quoted.nullable(),
  advocate_firm: Quoted.nullable(),
  case_type: z.string().nullable(),
  suggested_category: Category,
  chronology: z.array(z.object({ date: z.string().nullable(), fact: z.string().min(1), quote: z.string().min(1) })).max(20),
  amounts: z.array(Quoted).max(10),
  issues_raised: z.array(Quoted).max(10),
  documents_list: z.array(Quoted).max(15),
  outcome_sought: Quoted.nullable(),
  missing_information: z.array(z.string()).max(10),
  safety_concern: SafetyConcern,
  confidence: Confidence,
});
export type IntakeExtractionOutput = z.infer<typeof IntakeExtractionOutput>;

// ---------- Pipeline H: plain-language explanation of a law section ----------
export const ExplainOutput = z.object({ explanation: z.string().min(1).max(1200) });
export type ExplainOutput = z.infer<typeof ExplainOutput>;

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
