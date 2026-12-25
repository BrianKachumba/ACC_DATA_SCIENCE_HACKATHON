import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { checklistShare, detectorAgreement, rawChecklist, structuredChecklist } from "@/lib/evals/quality";

describe("complaint completeness checklist", () => {
  it("finds the items in a plain complaint", () => {
    const c = rawChecklist("I instructed Advocate Kamau on 10 March 2026 to file my claim and paid KSh 50,000. I attach the receipt. I want a refund.");
    expect(c).toEqual({ advocate: true, dates: true, amounts: true, instruction: true, documents: true, outcome: true });
    expect(checklistShare(c)).toBe(1);
  });
  it("counts structured items only when filled (and, for names, verified)", () => {
    const form = { advocate: { name: "Kamau", lsk_number: "", firm: "" }, complainant: { name: "", county: "" }, case_type: "", category: "", chronology: [], issues_raised: [], documents_list: [], outcome_sought: "", outcome_key: null, amounts: [] };
    expect(structuredChecklist(form, new Set()).advocate).toBe(false);
    expect(structuredChecklist(form, new Set(["advocate_name"])).advocate).toBe(true);
  });
  it("agrees with the hand-written answers on most test emails", () => {
    const rows = JSON.parse(readFileSync("tests/ai-evals/intake.json", "utf8"));
    for (const d of detectorAgreement(rows)) expect(d.agree / d.n).toBeGreaterThanOrEqual(0.75);
  });
});
