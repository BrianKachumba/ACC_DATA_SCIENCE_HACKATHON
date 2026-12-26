import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { fallbackCategory, fallbackCompleteness, fallbackTriage, fallbackUrgency } from "@/lib/triage-fallback";
import { fitTfidf, tfidfVector, trainTfidfModel, type TriageCase } from "@/lib/evals/triage";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import MODEL from "@/lib/triage-model.json";

describe("TF-IDF features", () => {
  it("keeps terms by document frequency and L2-normalises", () => {
    const v = fitTfidf(["fee note fee", "fee receipt", "file not released"], { minDf: 2 });
    expect(v.vocab).toEqual(["fee"]);
    const x = tfidfVector(v, "fee fee fee");
    expect(Math.hypot(...x)).toBeCloseTo(1, 6);
    expect(tfidfVector(v, "nothing in vocab")).toEqual([0]);
  });
});

describe("word-model triage fallback", () => {
  it("is trained only on the practice complaints, never the held-back ones", () => {
    const cases: TriageCase[] = JSON.parse(readFileSync("tests/ai-evals/triage.json", "utf8"));
    expect(MODEL.trained_on).toBe(cases.filter((c) => c.split === "dev").length);
    expect(MODEL.labels).toEqual([...COMPLAINT_CATEGORIES]);
  });

  it("matches a fresh training run (lib/triage-model.json is up to date)", () => {
    const cases: TriageCase[] = JSON.parse(readFileSync("tests/ai-evals/triage.json", "utf8"));
    const t = trainTfidfModel(cases.filter((c) => c.split === "dev").map((c) => ({ text: c.text, label: c.gold.category })), [...COMPLAINT_CATEGORIES]);
    expect(t.vectorizer.vocab.length).toBe(MODEL.vocab.length);
    expect(t.lambda).toBe(MODEL.lambda);
  }, 60_000);

  it("returns a valid category with probabilities", () => {
    const c = fallbackCategory("My advocate received the sale money for my land and has refused to release it to me.");
    expect(COMPLAINT_CATEGORIES).toContain(c.category);
    expect(c.probability).toBeGreaterThan(c.runner_up_probability);
    expect(c.probability).toBeLessThanOrEqual(1);
  });

  it("scores completeness from what the pack contains and names what is missing", () => {
    expect(fallbackCompleteness({}).score).toBe(0);
    const full = fallbackCompleteness({
      advocate_details: { name: "A. Advocate", lsk_number: "DEMO/1" },
      chronology: [{ date: "2026-10-02", event: "Paid deposit" }],
      documents_list: ["M-Pesa message"],
      outcome_sought: "Refund",
      issues_raised: ["I paid a deposit of 80,000 shillings in October and my advocate has not given me a receipt or done the work."],
    });
    expect(full.score).toBe(100);
    expect(fallbackCompleteness({ outcome_sought: "Refund" }).missing).toContain("Advocate's name");
  });

  it("flags time-critical words as high urgency, otherwise leaves it to the officer", () => {
    expect(fallbackUrgency("The auction of my land is on Friday").urgency).toBe("high");
    expect(fallbackUrgency("No updates for months").urgency).toBe("low");
    expect(fallbackTriage({ issues_raised: ["No updates for months"] }).urgency).toBe("medium");
  });

  it("says plainly in the rationale that the AI was unavailable", () => {
    expect(fallbackTriage({ issues_raised: ["Overcharged on the fee note"] }).rationale).toMatch(/AI was unavailable/);
  });
});
