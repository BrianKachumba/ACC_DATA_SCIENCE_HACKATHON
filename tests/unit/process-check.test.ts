import { describe, expect, it } from "vitest";
import { runProcessCheck } from "@/lib/process-check";

const today = new Date("2026-12-10");
const ids = (g: { id: string }[]) => g.map((x) => x.id).sort();

describe("Process check (rule based)", () => {
  it("Otieno persona: missing receipt and no update for over 30 days", () => {
    const gaps = runProcessCheck({
      hasAdvocateName: true,
      answersByStage: { S6: { has_advocate: "yes", amount_paid: 80000, has_receipts: "no", last_advocate_contact: "2026-10-20", proof_documents: ["Messages (SMS, WhatsApp, email)"] } },
      milestones: [{ occurred_on: "2026-10-15", kind: "payment", raw_text: "Paid 80,000 shillings" }],
      today,
    });
    expect(ids(gaps)).toEqual(["no_engagement_letter", "no_recent_update", "payments_without_receipts"]);
  });

  it("no gaps when everything is recorded", () => {
    const gaps = runProcessCheck({
      hasAdvocateName: true,
      answersByStage: { S2: { has_advocate: "yes", written_agreement: "yes", amount_paid: 5000, receipts: "yes", last_advocate_contact: "2026-12-01" } },
      milestones: [],
      today,
    });
    expect(gaps).toEqual([]);
  });

  it("repeated adjournments counted from milestones", () => {
    const gaps = runProcessCheck({
      hasAdvocateName: false,
      answersByStage: { S4: { adjournments_count: 1 } },
      milestones: [
        { occurred_on: "2026-11-01", kind: "event", raw_text: "Hearing adjourned" },
        { occurred_on: "2026-11-20", kind: "event", raw_text: "Adjourned again to January" },
      ],
      today,
    });
    expect(ids(gaps)).toContain("repeated_adjournments");
  });

  it("unexplained signature and no filed copies (S3)", () => {
    const gaps = runProcessCheck({
      hasAdvocateName: false,
      answersByStage: { S3: { asked_to_sign: "A consent", sign_explained: "no", received_copies: "partly" } },
      milestones: [],
      today,
    });
    expect(ids(gaps)).toEqual(["no_filed_copies", "unexplained_signature"]);
  });

  it("wording never states a conclusion about the advocate", () => {
    const gaps = runProcessCheck({
      hasAdvocateName: true,
      answersByStage: { S2: { written_agreement: "no", receipts: "no", amount_paid: 1 }, S3: { received_copies: "no", asked_to_sign: "x", sign_explained: "no" }, S5: { copy_given: "no" } },
      milestones: [{ occurred_on: "2026-01-01", kind: "advocate_advice", raw_text: "x" }],
      today,
    });
    const text = gaps.map((g) => `${g.title} ${g.detail} ${g.suggested_question}`).join(" ").toLowerCase();
    for (const w of ["negligent", "dishonest", "corrupt", "cheat", "against you", "fault", "failed to"]) expect(text).not.toContain(w);
  });
});
