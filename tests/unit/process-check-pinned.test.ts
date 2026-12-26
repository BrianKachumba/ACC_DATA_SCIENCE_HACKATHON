// Pinned process-check behaviour, added after mutation testing showed which conditions the
// example tests did not pin down. Exact titles, details and questions are checked because they
// are what the user reads (and must never sound like a conclusion about the advocate).
import { describe, expect, it } from "vitest";
import { runProcessCheck, type ProcessCheckInput } from "@/lib/process-check";

const today = new Date("2026-12-01T00:00:00Z");
const run = (x: Partial<ProcessCheckInput>) => runProcessCheck({ hasAdvocateName: false, answersByStage: {}, milestones: [], today, ...x });
const ids = (x: Partial<ProcessCheckInput>) => run(x).map((g) => g.id);

describe("process check, pinned", () => {
  it("returns nothing when nothing is known", () => {
    expect(run({})).toEqual([]);
  });

  it("produces every gap with its exact wording", () => {
    const g = run({
      hasAdvocateName: true,
      answersByStage: {
        S2: { written_agreement: "no", amount_paid: 5000, receipts: "partly" },
        S3: { received_copies: "no", asked_to_sign: "yes", sign_explained: "partly" },
        S4: { adjournments_count: 3, adjournment_reason_explained: "no" },
        S5: { copy_given: "no" },
      },
      milestones: [{ occurred_on: "2026-09-01", kind: "advocate_advice", raw_text: "Advocate called" }],
    });
    expect(g).toEqual([
      { id: expect.any(String), title: "No written engagement letter or fee agreement recorded", detail: "Your answers do not show a written agreement setting out the work and the fees.", suggested_question: "Could you please share a written engagement letter or fee agreement for my matter?" },
      { id: expect.any(String), title: "Payments recorded without receipts", detail: "You have recorded payments, but not receipts for all of them.", suggested_question: "Could you please send me receipts for the payments I have made so far?" },
      { id: expect.any(String), title: "No update recorded from your advocate for 91 days", detail: "The most recent contact you recorded was on 2026-09-01.", suggested_question: "Could you please give me an update on where my matter stands and what the next step is?" },
      { id: "no_filed_copies", title: "Copies of filed documents not yet received", detail: "You said you have not received copies of all documents filed in court.", suggested_question: "Could you please share copies of all the documents filed in my case so far?" },
      { id: expect.any(String), title: "Asked to sign something that was not fully explained", detail: "You recorded being asked to sign or agree to something without a full explanation.", suggested_question: "Before I sign, could you explain what this document does and how it affects my case?" },
      { id: expect.any(String), title: "3 adjournments recorded without a full explanation", detail: "Adjournments can be normal, but you have not recorded the reasons for all of them.", suggested_question: "Could you explain why each adjournment happened and how it affects the timeline of my case?" },
      { id: "no_judgment_copy", title: "No copy of the decision recorded", detail: "You said you have not been given a copy of the judgment or decision.", suggested_question: "Could you please share a copy of the judgment and explain any time limits that now apply?" },
    ]);
  });

  it("engagement letter: from S6 documents only when there is an advocate", () => {
    const s6 = { S6: { proof_documents: ["Receipts"] } };
    expect(ids({ answersByStage: s6 })).toEqual([]);
    expect(ids({ answersByStage: s6, hasAdvocateName: true }).length).toBe(1);
    expect(ids({ answersByStage: { S6: { proof_documents: ["Engagement letter or fee agreement", "Receipts"] } }, hasAdvocateName: true })).toEqual([]);
    expect(ids({ answersByStage: { S1: { has_advocate: "yes" }, ...s6 } }).length).toBe(1);
    expect(ids({ answersByStage: { S2: { written_agreement: "yes" } } })).toEqual([]);
    expect(ids({ answersByStage: { S2: { written_agreement: "partly" } } })).toEqual([]);
  });

  it("receipts: only once something was paid", () => {
    expect(ids({ answersByStage: { S2: { receipts: "no" } } })).toEqual([]);
    expect(ids({ answersByStage: { S2: { receipts: "no", amount_paid: "0" } } })).toEqual([]);
    expect(ids({ answersByStage: { S2: { receipts: "no", amount_paid: "100" } } }).length).toBe(1);
    expect(ids({ answersByStage: { S2: { receipts: "no" } }, milestones: [{ occurred_on: "2026-11-30", kind: "payment", raw_text: "Paid" }] }).length).toBe(1);
    expect(ids({ answersByStage: { S2: { receipts: "yes", amount_paid: 100 } } })).toEqual([]);
    expect(ids({ answersByStage: { S6: { amount_paid: 100, proof_documents: ["Bank statements"] } } }).length).toBe(1);
    expect(ids({ answersByStage: { S6: { amount_paid: 100, proof_documents: ["Bank statements", "Receipts"] } } })).toEqual([]);
  });

  it("no update: strictly over the threshold, from the latest advocate contact", () => {
    const m = (d: string, kind = "advocate_advice") => ({ occurred_on: d, kind, raw_text: "x" });
    expect(ids({ hasAdvocateName: true, milestones: [m("2026-11-01")] })).toEqual([]); // 30 days: not over
    expect(ids({ hasAdvocateName: true, milestones: [m("2026-10-31")] }).length).toBe(1); // 31 days
    expect(ids({ hasAdvocateName: false, milestones: [m("2026-01-01")] })).toEqual([]);
    expect(ids({ hasAdvocateName: true, milestones: [m("2026-01-01"), m("2026-11-20", "decision")] })).toEqual([]);
    expect(ids({ hasAdvocateName: true, milestones: [m("2026-01-01"), m("2026-11-20", "note")] }).length).toBe(1);
    expect(ids({ hasAdvocateName: true, milestones: [m("2026-01-01"), { occurred_on: "2026-11-20", kind: "note", raw_text: "x", advocate_advice_text: "  He said wait " }] })).toEqual([]);
    expect(ids({ hasAdvocateName: true, milestones: [m("2026-01-01"), { occurred_on: "2026-11-20", kind: "note", raw_text: "x", advocate_advice_text: "   " }] }).length).toBe(1);
    expect(ids({ hasAdvocateName: true, answersByStage: { S1: { last_advocate_contact: "2026-11-25" } }, milestones: [m("2026-01-01")] })).toEqual([]);
    expect(ids({ hasAdvocateName: true, answersByStage: { S1: { last_advocate_contact: "not a date" } } })).toEqual([]);
    expect(ids({ hasAdvocateName: true, answersByStage: { S1: { last_advocate_contact: "" } } })).toEqual([]);
  });

  it("signing and adjournments: the exact conditions", () => {
    expect(ids({ answersByStage: { S3: { sign_explained: "no" } } })).toEqual([]);
    expect(ids({ answersByStage: { S3: { asked_to_sign: "yes", sign_explained: "yes" } } })).toEqual([]);
    expect(ids({ answersByStage: { S3: { asked_to_sign: "yes", sign_explained: "no" } } }).length).toBe(1);
    expect(ids({ answersByStage: { S4: { adjournments_count: 1 } } })).toEqual([]);
    expect(ids({ answersByStage: { S4: { adjournments_count: 2 } } }).length).toBe(1);
    expect(ids({ answersByStage: { S4: { adjournments_count: 2, adjournment_reason_explained: "yes" } } })).toEqual([]);
    const adj = { occurred_on: "2026-11-01", kind: "hearing", raw_text: "Case ADJOURNED again" };
    expect(run({ milestones: [adj, adj] })[0]?.title).toBe("2 adjournments recorded without a full explanation");
    expect(run({ milestones: [adj, adj, adj], answersByStage: { S4: { adjournments_count: "2" } } })[0]?.title).toBe("3 adjournments recorded without a full explanation");
    expect(ids({ answersByStage: { S5: { copy_given: "partly" } } })).toEqual([]);
  });
});
