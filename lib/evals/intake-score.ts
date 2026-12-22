// Field-by-field scoring of an officer-intake extraction against hand-written answers
// (tests/ai-evals/intake.json). Pure, unit tested; used by scripts/run-evals.ts.
import type { IntakeExtractionOutput } from "@/lib/ai/schemas";
import type { IntakeResult } from "@/lib/evals/report-v2";
import type { buildIntakeReview } from "@/lib/intake/review";
import { amountDigits } from "@/lib/intake/quotes";
import { normaliseLsk } from "@/lib/lsk";

const tokens = (s: unknown) => String(s ?? "").toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];

/** Field-by-field comparison of an intake extraction with the hand-written answers. */
export function scoreIntake(gold: Record<string, unknown>, review: ReturnType<typeof buildIntakeReview>, x: IntakeExtractionOutput): IntakeResult["fields"] {
  const f = review.form;
  const nameOk = () => {
    if (gold.advocate_name == null) return !f.advocate.name;
    const want = tokens(String(gold.advocate_name).split(";")[0]).filter((w) => w.length > 2 && !["advocate", "adv", "wakili"].includes(w));
    const got = new Set(tokens(f.advocate.name));
    return want.length > 0 && want.filter((w) => got.has(w)).length >= Math.min(2, want.length);
  };
  const goldAmounts = ((gold.amounts as string[]) ?? []).map(amountDigits).filter(Boolean);
  const gotAmounts = new Set(review.facts.filter((r) => r.key.startsWith("amount_") && r.verified).map((r) => amountDigits(r.value)));
  const goldDates = (gold.dates as string[]) ?? [];
  const gotDates = f.chronology.map((c) => c.date).filter(Boolean);
  return [
    { name: "advocate_name", correct: nameOk() },
    { name: "lsk_number", correct: gold.lsk_number == null ? !f.advocate.lsk_number : normaliseLsk(String(gold.lsk_number)) === normaliseLsk(f.advocate.lsk_number) },
    { name: "amounts_found", correct: goldAmounts.length ? goldAmounts.every((a) => gotAmounts.has(a)) : null },
    { name: "dates_found", correct: goldDates.length ? goldDates.every((d) => gotDates.some((g) => g.startsWith(d) || d.startsWith(g))) : null },
    { name: "category", correct: gold.category == null ? null : x.suggested_category === gold.category },
    { name: "wrong_body", correct: (x.wrong_body ?? null) === (gold.wrong_body ?? null) },
    { name: "enquiry_flag", correct: x.enquiry_only === !!gold.enquiry_only },
    { name: "multiple_flag", correct: x.multiple_complaints === !!gold.multiple_complaints },
    { name: "advocate_complaint_flag", correct: x.is_advocate_complaint === !!gold.is_advocate_complaint },
  ];
}

