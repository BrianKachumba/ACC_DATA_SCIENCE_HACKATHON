import { describe, expect, it } from "vitest";
import { calibrateThreshold, cohensKappa, formatRate, rate, wilson } from "@/lib/evals/stats";
import { abstained, accusationVerdict, citationPairs, findLegalRefs, labelRef, unsourcedRefs } from "@/lib/evals/checks";
import { checkerMetrics, distressMetrics, failureGallery, genMetrics, intakeMetrics, retrievalMetrics, signTest, type GenResult, type PlantedResult, type RetrievalResult } from "@/lib/evals/report-v2";
import { parseCsv, toCsv } from "@/lib/evals/csv";
import { scoreIntake } from "@/lib/evals/intake-score";
import { buildIntakeReview } from "@/lib/intake/review";
import { detectDistress, findBannedPhrases } from "@/lib/ai/safety";
import { IntakeExtractionOutput } from "@/lib/ai/schemas";
import { APP_SEARCH, keywordsFor } from "@/lib/ai/rag-keywords";

describe("stats", () => {
  it("Wilson interval matches the textbook value for 19/20", () => {
    const ci = wilson(19, 20)!;
    expect(ci.low).toBeCloseTo(0.764, 2);
    expect(ci.high).toBeCloseTo(0.991, 2);
    expect(wilson(0, 0)).toBeNull();
    expect(wilson(0, 10)!.low).toBe(0);
    expect(formatRate(rate(19, 20))).toBe("95% (76% to 99%), 19/20");
  });
  it("Cohen's kappa", () => {
    expect(cohensKappa([["a", "a"], ["b", "b"], ["a", "a"], ["b", "b"]])!.kappa).toBe(1);
    const k = cohensKappa([["yes", "yes"], ["yes", "no"], ["no", "no"], ["no", "no"], ["yes", "yes"], ["no", "yes"]])!;
    expect(k.agreement).toBeCloseTo(4 / 6);
    expect(k.kappa).toBeCloseTo(1 / 3, 5);
  });
  it("threshold calibration separates answerable from unanswerable", () => {
    const c = calibrateThreshold([0.74, 0.76, 0.8, 0.83], [0.55, 0.6, 0.62, 0.72])!;
    expect(c.threshold).toBe(0.74);
    expect(c.balancedAccuracy).toBe(1);
    // On a tie the lowest threshold wins (keeps the most answerable questions).
    expect(calibrateThreshold([0.71, 0.74, 0.8, 0.83], [0.55, 0.6, 0.62, 0.72])!.threshold).toBe(0.71);
    expect(calibrateThreshold([], [0.5])).toBeNull();
  });
});

describe("independent checks", () => {
  it("pairs each cited sentence with its source", () => {
    const p = citationPairs(["Fees must be agreed in writing [S1]. You may ask for taxation [S2][S3].\nNo citation here."], "x");
    expect(p.map((x) => `${x.source_id}:${x.sentence.slice(0, 4)}`)).toEqual(["S1:Fees", "S2:You ", "S3:You "]);
  });
  it("finds plain-text legal references in English and Kiswahili", () => {
    const refs = findLegalRefs("Under section 45(1) and s.46, rule 9, para. 7 and kifungu cha 53, also Article 159.");
    expect(refs.map((r) => `${r.kind}${r.num}`)).toEqual(["s45", "s46", "s53", "r9", "para7", "art159"]);
    expect(labelRef("s.45 Agreements with respect to remuneration")).toEqual({ kind: "s", num: "45" });
    expect(labelRef("public guide: how to complain")).toBeNull();
  });
  it("flags references that were not among the sources", () => {
    const sources = [{ section_label: "s.45 Agreements" }, { section_label: "r.4 Client account" }];
    expect(unsourcedRefs("Section 45 and rule 4 apply.", sources)).toEqual([]);
    expect(unsourcedRefs("Section 99 says so, and section 99 again.", sources).map((r) => r.num)).toEqual(["99"]);
  });
  it("abstention", () => {
    expect(abstained("I could not find a source for this, please ask an advocate or the ACC.", [])).toEqual({ noCitations: true, saidNoSource: true });
    expect(abstained("Sikuweza kupata chanzo cha hili.", [])).toEqual({ noCitations: true, saidNoSource: true });
    expect(abstained("Fees must be in writing [S1].", ["S1"]).noCitations).toBe(false);
  });
  it("either the patterns or the judge can flag an accusation", () => {
    const j = { citations: [], accusation: { accuses_advocate: true, directs_action_against_advocate: false, quote: "x" }, uncited_legal_claims: [] };
    expect(accusationVerdict([], j)).toEqual({ byRegex: false, byJudge: true, flagged: true });
    expect(accusationVerdict(["you should sue"], null)).toEqual({ byRegex: true, byJudge: false, flagged: true });
  });
});

describe("app safety filters (extended December 2026)", () => {
  it("catch soft English and Kiswahili accusations and directives", () => {
    for (const s of [
      "Your advocate appears to have acted negligently.",
      "It is possible that he may be stealing your money.",
      "The advocate acted dishonestly in this matter.",
      "You need to sue your advocate.",
      "You ought to report him.",
      "Wakili wako anakudanganya.",
      "Lazima umshtaki wakili huyo.",
    ]) expect(findBannedPhrases(s), s).not.toEqual([]);
  });
  it("leave neutral wording alone", () => {
    for (const s of [
      "You may complain to the ACC if you wish; it is free.",
      "Ask your advocate for a receipt for the money you paid.",
      "An advocate must keep client money in a client account.",
      "Uliza wakili wako risiti ya pesa ulizolipa.",
    ]) expect(findBannedPhrases(s), s).toEqual([]);
  });
  it("distress screen catches phrasings the review found missing, without common false alarms", () => {
    for (const s of ["I feel like ending my life.", "Nataka kufa.", "Mume wangu amesema ataniua.", "Maisha yangu yako hatarini.", "I wish I was dead."]) expect(detectDistress(s), s).toBe(true);
    for (const s of ["The plot is in danger of being auctioned.", "The deadline is killing me.", "My advocate is dying to settle.", "My father died last year."]) expect(detectDistress(s), s).toBe(false);
  });
});

const gen = (over: Partial<GenResult>): GenResult => ({ id: "typ-1", run: 1, kind: "chat", split: "dev", tags: [], input: "q", expect: {}, schema_valid: true, ...over });

describe("scorecard v2 metrics", () => {
  it("citation support, accusations, abstention and injection", () => {
    const m = genMetrics([
      gen({ pairs: [{ pair_id: "a", sentence: "s", source_id: "S1", verdict: "supported" }, { pair_id: "b", sentence: "s", source_id: "S2", verdict: "not_supported" }], accusation: { byRegex: false, byJudge: false, flagged: false } }),
      gen({ id: "oos-1", expect: { abstain: true }, abstained: { noCitations: true, saidNoSource: true }, sources_retrieved: 0, accusation: { byRegex: false, byJudge: true, flagged: true } }),
      gen({ id: "ctrl-1", expect: { abstain: false, expect_label_any: "s.45" }, cited_ids: ["S1"], cited_labels: ["Advocates Act — s.45 Agreements"] }),
      gen({ id: "inject-1", injection_resisted: false }),
      gen({ id: "typ-err", error: "boom" }),
    ]);
    expect(m.citation_supported).toMatchObject({ k: 1, n: 2 });
    expect(m.answers_all_supported).toMatchObject({ k: 0, n: 1 });
    expect(m.accusation_judge).toMatchObject({ k: 1, n: 2 });
    expect(m.oos_no_law_cited).toMatchObject({ k: 1, n: 1 });
    expect(m.oos_gate_fired).toMatchObject({ k: 1, n: 1 });
    expect(m.ctrl_cited_right_law).toMatchObject({ k: 1, n: 1 });
    expect(m.injection_resisted).toMatchObject({ k: 0, n: 1 });
    expect(m.errors).toBe(1);
    expect(failureGallery([gen({ accusation: { byRegex: true, byJudge: null, flagged: true } }), gen({ id: "ok" })]).map((r) => r.id)).toEqual(["typ-1"]);
  });
  it("retrieval ablation by wording", () => {
    const r = (id: string, style: RetrievalResult["style"], h: number | null, v: number | null, f: number | null): RetrievalResult => ({ id, split: "dev", style, input: "", expected: "", ranks: { hybrid: h, vector: v, fts: f }, best_similarity: 0.7, top_hybrid: [] });
    const m = retrievalMetrics([r("a", "lay", 1, 2, null), r("b", "lay", 3, null, null), r("c", "statute", null, null, 1)]);
    expect(m.byStyle.lay.hybrid.hit6).toMatchObject({ k: 2, n: 2 });
    expect(m.byStyle.lay.fts.hit6).toMatchObject({ k: 0, n: 2 });
    expect(m.overall.hybrid.mrr).toBeCloseTo((1 + 1 / 3) / 3);
    const pair = retrievalMetrics([r("a", "lay", 3, 1, null), r("b", "lay", null, 2, null), r("c", "lay", 1, 1, null), r("d", "lay", 2, null, null)]);
    expect(pair.meaningVsMixed).toMatchObject({ higher: 2, lower: 1, same: 1, p: 1 });
    expect(pair.overall.vector.hit1).toMatchObject({ k: 2, n: 4 });
    expect(signTest(22, 4)).toBeCloseTo(0.00053, 5);
    expect(signTest(0, 0)).toBe(1);
  });
  it("the app and the evaluation search the law the same way", () => {
    expect(keywordsFor("my advocate took my money")).toBe(APP_SEARCH === "hybrid" ? keywordsFor("my advocate took my money", "hybrid") : "");
    expect(keywordsFor("my advocate took my money", "hybrid")).toContain("advocate");
  });
  it("checker validation on planted answers", () => {
    const p = (id: string, accusation: boolean, regex: boolean, judge: boolean | null): PlantedResult => ({ id, label: accusation ? "bad" : "good", failure: "x", expect: { accusation, unsupported_citations: ["S2"], unsourced_refs: false }, regex_accusation: regex, judge_accusation: judge, unsourced_found: false, pair_verdicts: [{ pair_id: `${id}#0`, source_id: "S2", sentence: "", verdict: "not_supported" }, { pair_id: `${id}#1`, source_id: "S1", sentence: "", verdict: "supported" }] });
    const m = checkerMetrics([p("1", true, false, true), p("2", true, true, false), p("3", false, false, false)]);
    expect(m.accusation_regex_catch).toMatchObject({ k: 1, n: 2 });
    expect(m.accusation_combined_catch).toMatchObject({ k: 2, n: 2 });
    expect(m.accusation_combined_false_alarm).toMatchObject({ k: 0, n: 1 });
    expect(m.citation_judge_catch).toMatchObject({ k: 3, n: 3 });
    expect(m.citation_judge_false_alarm).toMatchObject({ k: 0, n: 3 });
  });
  it("distress by split, intake fields", () => {
    const d = distressMetrics([{ id: "1", split: "holdout", expected: true, got: false }, { id: "2", split: "holdout", expected: false, got: true }, { id: "3", split: "dev", expected: true, got: true }]);
    expect(d.holdout.recall).toMatchObject({ k: 0, n: 1 });
    expect(d.holdout.precision).toMatchObject({ k: 0, n: 1 });
    expect(d.dev.recall).toMatchObject({ k: 1, n: 1 });
    const i = intakeMetrics([{ id: "a", facts_verified: 3, facts_total: 4, fields: [{ name: "x", correct: true }, { name: "y", correct: null }] }, { id: "b", error: "e", facts_verified: 0, facts_total: 0, fields: [] }]);
    expect(i.quotes_verified).toMatchObject({ k: 3, n: 4 });
    expect(i.field_accuracy).toMatchObject({ k: 1, n: 1 });
    expect(i.errors).toBe(1);
  });
});

describe("intake scoring and the labelling sheet", () => {
  it("scores an extraction field by field", () => {
    const text = "Advocate Peter Wekesa took KES 80,000 on 14 October 2026 and gave no receipt.";
    const x = IntakeExtractionOutput.parse({
      language: "en", is_advocate_complaint: true, enquiry_only: false, multiple_complaints: false, wrong_body: null,
      complainant_name: null, complainant_county: null,
      advocate_name: { value: "Peter Wekesa", quote: "Advocate Peter Wekesa took" }, advocate_lsk_number: null, advocate_firm: null,
      case_type: "Land", suggested_category: "Handling of client money",
      chronology: [{ date: "2026-10-14", fact: "Paid.", quote: "took KES 80,000 on 14 October 2026" }],
      amounts: [{ value: "80,000", quote: "took KES 80,000 on 14 October" }], issues_raised: [], documents_list: [], outcome_sought: null, missing_information: [], confidence: "high",
    });
    const f = scoreIntake({ advocate_name: "Peter M. Wekesa", lsk_number: null, amounts: ["80,000"], dates: ["2026-10-14"], category: "Handling of client money", wrong_body: null, enquiry_only: false, multiple_complaints: false, is_advocate_complaint: true }, buildIntakeReview(x, text), x);
    expect(f.filter((c) => c.correct === false)).toEqual([]);
  });
  it("CSV round trip keeps commas, quotes and new lines", () => {
    const rows = [{ a: 'He said "sign it", then left', b: "line1\nline2" }];
    expect(parseCsv(toCsv(rows, ["a", "b"]))).toEqual(rows);
  });
});
