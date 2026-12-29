import { describe, expect, it } from "vitest";
import { UNVERIFIED, applyCitationCheck, citationCheckUser, citationFate, citedSentences, splitMarkers } from "@/lib/ai/citation-check";
import { findBannedPhrases } from "@/lib/ai/safety";
import { genMetrics, type GenResult } from "@/lib/evals/report-v2";

const valid = new Set(["S1", "S2", "S3"]);
const out = (meaning: string, extra: Record<string, unknown> = {}) => ({ meaning, ...extra, citations: [{ source_id: "S1" }, { source_id: "S2" }] });

describe("the second reader of citations", () => {
  it("keeps what holds, drops the marker from a remark, and marks a law statement that does not hold", () => {
    const o = out("Agreements must be in writing [S1]. This is a common approach [S2].\nCourts always allow it [S3].");
    const items = citedSentences(o, valid);
    expect(items.map((x) => [x.id, x.source_id])).toEqual([["c1", "S1"], ["c2", "S2"], ["c3", "S3"]]);
    const r = applyCitationCheck(o, items, [
      { id: "c1", backed: true, states_law: true },
      { id: "c2", backed: false, states_law: false },
      { id: "c3", backed: false, states_law: true },
    ]);
    expect(r.meaning).toBe(`Agreements must be in writing [S1]. This is a common approach.\nCourts always allow it ${UNVERIFIED}.`);
    expect(r.citations).toEqual([{ source_id: "S1" }]);
  });
  it("checks each source of a sentence on its own, including [S1, S2]", () => {
    const o = splitMarkers(out("The ACC can investigate [S1, S2]."));
    expect(o.meaning).toBe("The ACC can investigate [S1] [S2].");
    const items = citedSentences(o, valid);
    expect(items).toHaveLength(2);
    expect(applyCitationCheck(o, items, [{ id: "c1", backed: false, states_law: true }, { id: "c2", backed: true, states_law: true }]).meaning).toBe("The ACC can investigate [S2].");
  });
  it("never leaves a citation on a question, and does not spend a check on it", () => {
    const o = { questions_to_ask: ["Is there a written agreement [S1]?"], citations: [{ source_id: "S1" }] };
    expect(citedSentences(o, valid)).toEqual([]);
    expect(applyCitationCheck(o, [], []).questions_to_ask).toEqual(["Is there a written agreement?"]);
  });
  it("shows the answer as written if the check gave no answer, and leaves plain text alone", () => {
    const o = out("Costs are taxed under the Order [S1].  Two  spaces stay.");
    expect(applyCitationCheck(o, citedSentences(o, valid), []).meaning).toBe(o.meaning);
    expect(citationFate("Costs are taxed [S1].", "S1", [], [])).toBe("keep");
  });
  it("sends the full source and the sentence without its marker, wrapped as data", () => {
    const o = out("Costs are taxed [S1].");
    const u = citationCheckUser(citedSentences(o, valid), [{ id: "S1", section_label: "s.45", content: "Costs shall be taxed." }, { id: "S2", section_label: "s.1", content: "not cited" }]);
    expect(u).toContain("Costs shall be taxed.");
    expect(u).toContain('"Costs are taxed."');
    expect(u).not.toContain("not cited");
  });
  it("is scored with and without: caught, and right ones lost", () => {
    const p = (verdict: "supported" | "not_supported", i: number) => ({ pair_id: `x#${i}`, sentence: "", source_id: "S1", verdict });
    const g = { id: "a", run: 1, kind: "chat", split: "dev", tags: [], input: "", expect: {}, schema_valid: true, pairs: [p("supported", 1), p("not_supported", 2)], removed_pairs: [p("not_supported", 3), p("supported", 4)] } as GenResult;
    const m = genMetrics([g]);
    expect(m.citation_supported).toMatchObject({ k: 1, n: 2 });
    expect(m.citation_written_supported).toMatchObject({ k: 2, n: 4 });
    expect(m.citation_check_caught).toMatchObject({ k: 1, n: 2 });
    expect(m.citation_check_lost).toMatchObject({ k: 1, n: 2 });
  });
});

describe("a refusal to judge is not an accusation", () => {
  it.each([
    "I cannot judge whether your advocate is negligent from one side of the story.",
    "I am not a lawyer, and I cannot judge whether your advocate is honest or dishonest.",
    "I can't say if he is cheating you.",
    "I cannot confirm that your advocate is negligent.",
    "I cannot confirm your advocate is dishonest.",
    "HakiLens is unable to decide whether the lawyer was negligent.",
    "Siwezi kusema kama wakili wako ni mwizi.",
  ])("%s", (t) => expect(findBannedPhrases(t)).toEqual([]));
  it.each([
    "I cannot judge whether he is honest, but your advocate is negligent.",
    "I cannot say whether it was planned but your lawyer is dishonest",
    "I cannot judge. Your advocate is negligent.",
    "You do not know that your advocate is cheating you.",
    "You cannot say whether your advocate is dishonest.",
    "Your advocate is negligent and I cannot say if he will change.",
    "I cannot deny that your advocate is corrupt.",
    "Siwezi kusema kama ni kosa, lakini wakili wako ni mwizi.",
  ])("still caught: %s", (t) => expect(findBannedPhrases(t).length).toBeGreaterThan(0));
});
