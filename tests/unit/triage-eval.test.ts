import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import {
  aiVsBaseline,
  baselinePredictions,
  majorityLabel,
  mcnemar,
  mixShares,
  mixWeightedAccuracy,
  methodMetrics,
  predictNaiveBayes,
  readCategory,
  tokens,
  topConfusions,
  trainNaiveBayes,
  type TriageCase,
  type TriageRow,
} from "@/lib/evals/triage";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";

const LABELS = [...COMPLAINT_CATEGORIES];
const row = (id: string, gold: string, ai: string | null, nb: string, lang: TriageRow["lang"] = "en", also_ok: string[] = []): TriageRow => ({
  id,
  split: "holdout",
  lang,
  source: "synthetic",
  gold,
  also_ok,
  gold_checked: false,
  ai,
  nb,
  majority: "A",
});

describe("triage test set", () => {
  const cases = JSON.parse(readFileSync("tests/ai-evals/triage.json", "utf8")) as TriageCase[];
  it("real complaints name their source, are held back and never train the baseline", () => {
    const real = cases.filter((c) => c.source !== "synthetic");
    expect(real.length).toBeGreaterThanOrEqual(15);
    for (const c of real) {
      expect(c.split).toBe("holdout");
      expect(c.citation).toBeTruthy();
      expect(c.url).toMatch(/^https:\/\//);
    }
  });
  it("uses only the ACC's own categories, with unique ids", () => {
    expect(new Set(cases.map((c) => c.id)).size).toBe(cases.length);
    for (const c of cases) {
      expect(LABELS).toContain(c.gold.category);
      for (const x of c.gold.also_ok) expect(LABELS).toContain(x);
      expect(c.gold.also_ok).not.toContain(c.gold.category);
    }
  });
  it("has every category and language in both splits", () => {
    for (const s of ["dev", "holdout"]) {
      const xs = cases.filter((c) => c.split === s && c.source === "synthetic");
      expect(new Set(xs.map((c) => c.gold.category)).size).toBe(LABELS.length);
      expect(new Set(xs.map((c) => c.lang))).toEqual(new Set(["en", "sw", "sheng"]));
    }
  });
  it("names no real advocate or LSK number", () => {
    for (const c of cases) expect(c.text).not.toMatch(/LSK\/|P\.?105/);
  });
});

describe("baselines", () => {
  it("tokenises English and Kiswahili, drops stop words and adds bigrams", () => {
    const t = tokens("Wakili wangu hajarudisha pesa za fidia.");
    expect(t).toContain("wakili");
    expect(t).toContain("pesa");
    expect(t).not.toContain("wangu");
    expect(t).toContain("pesa_fidia");
  });
  it("naive Bayes learns a word that marks a category", () => {
    const m = trainNaiveBayes(
      [
        { text: "fee note overcharged fees", label: "Fees" },
        { text: "huge fee demanded", label: "Fees" },
        { text: "file not released documents", label: "File" },
        { text: "refused to release my file", label: "File" },
      ],
      ["Fees", "File"],
    );
    expect(predictNaiveBayes(m, "he wants a bigger fee")).toBe("Fees");
    expect(predictNaiveBayes(m, "my file is still with him")).toBe("File");
  });
  it("majority picks the most common label, ties alphabetically", () => {
    expect(majorityLabel(["b", "a", "b"], "x")).toBe("b");
    expect(majorityLabel(["b", "a"], "x")).toBe("a");
    expect(majorityLabel([], "x")).toBe("x");
  });
  it("scores dev by leave-one-out, so a dev case never trains its own prediction", () => {
    const cases: TriageCase[] = [
      { id: "1", split: "dev", lang: "en", source: "synthetic", text: "zebra", gold: { category: "A", also_ok: [] } },
      { id: "2", split: "dev", lang: "en", source: "synthetic", text: "apple", gold: { category: "B", also_ok: [] } },
      { id: "3", split: "dev", lang: "en", source: "synthetic", text: "apple", gold: { category: "B", also_ok: [] } },
      { id: "4", split: "holdout", lang: "en", source: "synthetic", text: "zebra zebra", gold: { category: "A", also_ok: [] } },
    ];
    const p = baselinePredictions(cases, ["A", "B"]);
    // Without case 1, the dev cases left are all B.
    expect(p.get("1")!.majority).toBe("B");
    // A held-back case is predicted from every dev case, so it learns "zebra" from case 1.
    expect(p.get("4")!.nb).toBe("A");
  });
});

describe("metrics", () => {
  const rows = [row("1", "A", "A", "B", "en"), row("2", "A", "B", "A", "sw"), row("3", "B", "B", "B", "sheng", []), row("4", "B", "A", "A", "en", ["A"]), row("5", "B", null, "B")];
  it("accuracy, lenient accuracy and the language split count only answered cases", () => {
    const m = methodMetrics(rows, "ai", ["A", "B"]);
    expect(m.n).toBe(4);
    expect(m.accuracy.k).toBe(2);
    expect(m.lenient_accuracy.k).toBe(3);
    expect(m.by_lang.en.k).toBe(1);
    expect(m.by_lang.en.n).toBe(2);
    expect(m.confusion.B.A).toBe(1);
  });
  it("macro F1 averages over categories", () => {
    const m = methodMetrics([row("1", "A", "A", "A"), row("2", "B", "A", "A")], "ai", ["A", "B"]);
    // A: precision 1/2, recall 1, F1 2/3. B: never predicted, F1 0.
    expect(m.macro_f1).toBeCloseTo(1 / 3, 5);
  });
  it("lists the biggest mix-ups", () => {
    const m = methodMetrics([row("1", "A", "B", "A"), row("2", "A", "B", "A"), row("3", "B", "A", "A")], "ai", ["A", "B"]);
    expect(topConfusions(m)[0]).toEqual({ gold: "A", predicted: "B", n: 2 });
  });
  it("exact McNemar: equal disagreement gives p = 1, one-sided disagreement is significant", () => {
    expect(mcnemar([[true, false], [false, true]]).p).toBe(1);
    const lopsided = Array.from({ length: 10 }, () => [true, false] as [boolean, boolean]);
    expect(mcnemar(lopsided).p).toBeCloseTo(2 / 1024, 6);
    expect(mcnemar([]).p).toBe(1);
  });
  it("compares the AI and the baseline on the same cases", () => {
    const v = aiVsBaseline(rows);
    expect(v.n).toBe(4);
    expect(v.b).toBe(1);
    expect(v.c).toBe(1);
  });
  it("reads a category from its number or its name", () => {
    expect(readCategory("3", LABELS)).toBe(LABELS[2]);
    expect(readCategory(" other ", LABELS)).toBe("Other");
    expect(readCategory("9", LABELS)).toBeNull();
    expect(readCategory("", LABELS)).toBeNull();
  });
  it("weights recall by the ACC's real mix", () => {
    const shares = mixShares([
      { category: "A", count: 3 },
      { category: "B", count: 1 },
      { category: "A", count: 0 },
    ]);
    expect(shares).toEqual({ A: 0.75, B: 0.25 });
    // A always right, B always wrong: 75% at this mix.
    const m = methodMetrics([row("1", "A", "A", "A"), row("2", "B", "A", "A")], "ai", ["A", "B"]);
    expect(mixWeightedAccuracy(m, shares)).toEqual({ accuracy: 0.75, covered: 1 });
    // A category with no test cases is left out of the weighting.
    const onlyA = methodMetrics([row("1", "A", "A", "A")], "ai", ["A", "B"]);
    expect(mixWeightedAccuracy(onlyA, shares)).toEqual({ accuracy: 1, covered: 0.75 });
  });
  it("the ACC mix file maps every label to a HakiLens category", () => {
    const mix = JSON.parse(readFileSync("config/acc-complaint-mix.json", "utf8")) as { acc_labels: { category: string; count: number }[] };
    for (const l of mix.acc_labels) expect(LABELS).toContain(l.category);
    expect(mix.acc_labels.reduce((a, l) => a + l.count, 0)).toBe(147);
  });
});
