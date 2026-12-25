// Do complaints reach the ACC complete? The items an officer needs before acting on a complaint,
// checked two ways on the same received emails and letters (tests/ai-evals/intake.json):
//   raw        - can the item be found in the text at all (keyword and pattern search)?
//   structured - after HakiLens intake, is it a filled field the officer can act on (and, for
//                facts, backed by a verbatim quote checked by code)?
// HakiLens cannot add facts the complainant did not give. What it changes is that present facts
// become structured and checkable, and missing ones are listed so the officer can ask for them
// (Messages → request information). Pure and unit tested.
import type { IntakeFormDraft } from "@/lib/intake/review";

export const CHECKLIST = [
  { key: "advocate", label: "Advocate identified (name, LSK number or firm)" },
  { key: "dates", label: "Dates of the main events" },
  { key: "amounts", label: "Amounts of money involved" },
  { key: "instruction", label: "What the advocate was instructed to do" },
  { key: "documents", label: "Supporting documents mentioned" },
  { key: "outcome", label: "What the complainant wants" },
] as const;
export type ChecklistKey = (typeof CHECKLIST)[number]["key"];
export type Checklist = Record<ChecklistKey, boolean>;

const DATE = /\b(\d{1,2}(st|nd|rd|th)?\s+(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.?,?\s+\d{4}|\d{4}-\d{2}-\d{2}|\d{1,2}\/\d{1,2}\/\d{2,4}|(januari|februari|machi|aprili|mei|juni|julai|agosti|septemba|oktoba|novemba|desemba)\s+\d{4})\b/i;
const MONEY = /\b(ksh\.?|kes|shs?\.?|shillings?|sh\.)\s*[\d,]+|\b[\d]{1,3}(,\d{3})+\b|\b\d+\s*(k|million|m)\b\s*(shillings|bob)?|\bshilingi\b/i;
const ADVOCATE = /\bADVOCATE\s+[A-Z]{2,}|\b([Aa]dvocate|[Ww]akili|[Ll]awyer|[Cc]ounsel)\s+(Mr\.?\s+|Mrs\.?\s+|Ms\.?\s+)?[A-Z][a-z]+|\b(Mr|Mrs|Ms|Dr|Bw|Bi)\.?\s+[A-Z][a-z]+|\b[A-Z][a-z]+\s+(&|and)\s+[A-Z][a-z]+\s+([Aa]dvocates|[Aa]ssociates|[Cc]o\.?)|\b[A-Z][a-z]+\s+[Aa]dvocates\b|\bLSK\b|P\.?\s*105\b/;
const INSTRUCTION = /\b(instructed|hired|engaged|retained|to (file|represent|act|handle|defend|sue|transfer|register|draft)|nilimpa kazi|kunisimamia|kufungua kesi)\b/i;
const DOCUMENTS = /\b(receipt|agreement|fee note|letter|invoice|statement|m-?pesa|contract|title deed|attached|attach|copy|copies|risiti|barua|mkataba)\b/i;
const OUTCOME = /\b(i (want|would like|ask|request|pray|kindly request)|please (help|assist|intervene|order)|refund|return (my|the) (money|file|documents)|compensat|take action|nataka|naomba|ningependa)\b/i;

export function rawChecklist(text: string): Checklist {
  return {
    advocate: ADVOCATE.test(text),
    dates: DATE.test(text),
    amounts: MONEY.test(text),
    instruction: INSTRUCTION.test(text),
    documents: DOCUMENTS.test(text),
    outcome: OUTCOME.test(text),
  };
}

/** The same items as filled fields of the intake form (facts count only when their quote checked out). */
export function structuredChecklist(form: IntakeFormDraft, verifiedKeys: Set<string>): Checklist {
  return {
    advocate: (!!form.advocate.name && verifiedKeys.has("advocate_name")) || !!form.advocate.lsk_number || (!!form.advocate.firm && verifiedKeys.has("advocate_firm")),
    dates: form.chronology.some((c) => !!c.date),
    amounts: form.amounts.length > 0,
    instruction: form.issues_raised.length > 0 || form.chronology.length > 0,
    documents: form.documents_list.length > 0,
    outcome: !!form.outcome_sought.trim(),
  };
}

export function checklistShare(c: Checklist): number {
  return CHECKLIST.filter((i) => c[i.key]).length / CHECKLIST.length;
}

/**
 * How well the raw-text detectors agree with the hand-written answers, for the three items the
 * answers record (advocate named, amounts, dates): the detectors are measured, not assumed.
 */
export function detectorAgreement(rows: { text: string; gold: { advocate_name?: unknown; amounts?: unknown[]; dates?: unknown[] } }[]) {
  const items = [
    { key: "advocate" as const, gold: (g: (typeof rows)[number]["gold"]) => g.advocate_name != null },
    { key: "amounts" as const, gold: (g: (typeof rows)[number]["gold"]) => (g.amounts ?? []).length > 0 },
    { key: "dates" as const, gold: (g: (typeof rows)[number]["gold"]) => (g.dates ?? []).length > 0 },
  ];
  return items.map((it) => {
    const agree = rows.filter((r) => rawChecklist(r.text)[it.key] === it.gold(r.gold)).length;
    return { key: it.key, agree, n: rows.length };
  });
}
