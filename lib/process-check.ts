// Process check (Spec Section 9.7). RULE BASED, NO AI: deterministic code computed from the
// user's own answers and milestones, so it is testable and cannot hallucinate.
// Wording describes a GAP IN INFORMATION, never a conclusion about the advocate.
import { ACC_CONFIG } from "@/lib/config/acc";
import { UNKNOWN } from "@/lib/config/stages";

export type Answers = Record<string, unknown>;
export type MilestoneLite = { occurred_on: string; kind: string; raw_text: string; advocate_advice_text?: string | null };

export type Gap = { id: string; title: string; detail: string; suggested_question: string };

export type ProcessCheckInput = {
  hasAdvocateName: boolean;
  answersByStage: Record<string, Answers>; // e.g. { S2: {...}, S6: {...} }
  milestones: MilestoneLite[];
  today?: Date;
};

const isNo = (v: unknown) => v === "no";
const isNoOrPartly = (v: unknown) => v === "no" || v === "partly";
const known = (v: unknown) => v !== undefined && v !== null && v !== "" && v !== UNKNOWN;

function daysBetween(a: Date, b: Date) {
  return Math.floor((b.getTime() - a.getTime()) / 86_400_000);
}

/** Merge every stage's answers; later stages win for shared keys (common questions). */
function merged(answersByStage: Record<string, Answers>): Answers {
  return Object.keys(answersByStage)
    .sort()
    .reduce<Answers>((acc, k) => ({ ...acc, ...answersByStage[k] }), {});
}

export function runProcessCheck(input: ProcessCheckInput): Gap[] {
  const today = input.today ?? new Date();
  const a = merged(input.answersByStage);
  const s2 = input.answersByStage.S2 ?? {};
  const s3 = input.answersByStage.S3 ?? {};
  const s4 = input.answersByStage.S4 ?? {};
  const s5 = input.answersByStage.S5 ?? {};
  const s6 = input.answersByStage.S6 ?? {};
  const gaps: Gap[] = [];
  const hasAdvocate = a.has_advocate === "yes" || input.hasAdvocateName;

  // 1. No written engagement letter or fee agreement recorded.
  const s6Docs = Array.isArray(s6.proof_documents) ? (s6.proof_documents as string[]) : [];
  if (isNo(s2.written_agreement) || (Object.keys(s6).length > 0 && !s6Docs.some((d) => d.startsWith("Engagement letter")) && hasAdvocate)) {
    gaps.push({
      id: "no_engagement_letter",
      title: "No written engagement letter or fee agreement recorded",
      detail: "Your answers do not show a written agreement setting out the work and the fees.",
      suggested_question: "Could you please share a written engagement letter or fee agreement for my matter?",
    });
  }

  // 2. Payments recorded without receipts.
  const paymentMilestones = input.milestones.filter((m) => m.kind === "payment");
  const paidSomething = Number(s2.amount_paid) > 0 || Number(s6.amount_paid) > 0 || paymentMilestones.length > 0;
  const receiptsMissing =
    isNoOrPartly(s2.receipts) ||
    isNoOrPartly(s6.has_receipts) ||
    (Object.keys(s6).length > 0 && s6Docs.length > 0 && !s6Docs.includes("Receipts"));
  if (paidSomething && receiptsMissing) {
    gaps.push({
      id: "payments_without_receipts",
      title: "Payments recorded without receipts",
      detail: "You have recorded payments, but not receipts for all of them.",
      suggested_question: "Could you please send me receipts for the payments I have made so far?",
    });
  }

  // 3. No update from the advocate for more than N days.
  if (hasAdvocate) {
    const dates: Date[] = [];
    if (known(a.last_advocate_contact)) dates.push(new Date(String(a.last_advocate_contact)));
    for (const m of input.milestones) {
      if (m.kind === "advocate_advice" || m.kind === "decision" || (m.advocate_advice_text ?? "").trim()) {
        dates.push(new Date(m.occurred_on));
      }
    }
    const valid = dates.filter((d) => !Number.isNaN(d.getTime()));
    if (valid.length > 0) {
      const latest = new Date(Math.max(...valid.map((d) => d.getTime())));
      const days = daysBetween(latest, today);
      if (days > ACC_CONFIG.noUpdateDaysThreshold) {
        gaps.push({
          id: "no_recent_update",
          title: `No update recorded from your advocate for ${days} days`,
          detail: `The most recent contact you recorded was on ${latest.toISOString().slice(0, 10)}.`,
          suggested_question: "Could you please give me an update on where my matter stands and what the next step is?",
        });
      }
    }
  }

  // 4. No copies of filed documents received.
  if (isNoOrPartly(s3.received_copies)) {
    gaps.push({
      id: "no_filed_copies",
      title: "Copies of filed documents not yet received",
      detail: "You said you have not received copies of all documents filed in court.",
      suggested_question: "Could you please share copies of all the documents filed in my case so far?",
    });
  }

  // 5. Asked to sign something that was not explained.
  if (known(s3.asked_to_sign) && isNoOrPartly(s3.sign_explained)) {
    gaps.push({
      id: "unexplained_signature",
      title: "Asked to sign something that was not fully explained",
      detail: "You recorded being asked to sign or agree to something without a full explanation.",
      suggested_question: "Before I sign, could you explain what this document does and how it affects my case?",
    });
  }

  // 6. Repeated adjournments with no explanation given.
  const adjournMilestones = input.milestones.filter((m) => /adjourn/i.test(m.raw_text)).length;
  const adjournCount = Math.max(Number(s4.adjournments_count) || 0, adjournMilestones);
  if (adjournCount >= 2 && (isNoOrPartly(s4.adjournment_reason_explained) || !known(s4.adjournment_reason_explained))) {
    gaps.push({
      id: "repeated_adjournments",
      title: `${adjournCount} adjournments recorded without a full explanation`,
      detail: "Adjournments can be normal, but you have not recorded the reasons for all of them.",
      suggested_question: "Could you explain why each adjournment happened and how it affects the timeline of my case?",
    });
  }

  // 7. No copy of the judgment.
  if (isNo(s5.copy_given)) {
    gaps.push({
      id: "no_judgment_copy",
      title: "No copy of the decision recorded",
      detail: "You said you have not been given a copy of the judgment or decision.",
      suggested_question: "Could you please share a copy of the judgment and explain any time limits that now apply?",
    });
  }

  return gaps;
}
