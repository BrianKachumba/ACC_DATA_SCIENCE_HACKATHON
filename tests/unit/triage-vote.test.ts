import { describe, expect, it } from "vitest";
import { majorityVote, triageVotes, voteLevel, voteTemperature } from "@/lib/triage-vote";
import { chooseLambda, predictLogReg, probaLogReg, trainLogReg } from "@/lib/evals/logreg";
import { embeddingPredictions, methodMetrics, textHash, voteCalibration, type TriageCase, type TriageEmbeddings, type TriageRow } from "@/lib/evals/triage";

describe("consensus voting", () => {
  it("takes the majority and reports how many runs agreed", () => {
    const v = majorityVote(["Fees or overcharging", "Handling of client money", "Fees or overcharging"])!;
    expect(v.category).toBe("Fees or overcharging");
    expect(v.agree).toBe(2);
    expect(v.answered).toBe(3);
    expect(v.agreement).toBeCloseTo(2 / 3);
    expect(v.level).toBe("medium");
  });

  it("gives a three-way split to the first answer, at low confidence", () => {
    const v = majorityVote(["Other", "Conflict of interest", "Fees or overcharging"])!;
    expect(v.category).toBe("Other");
    expect(v.level).toBe("low");
  });

  it("does not count failed runs as disagreement", () => {
    const v = majorityVote(["Other", null, "Other"], 3)!;
    expect(v).toMatchObject({ category: "Other", agree: 2, answered: 2, requested: 3, agreement: 1, level: "medium" });
    expect(majorityVote([null, undefined])).toBeNull();
  });

  it("only calls it high when at least three runs all agreed", () => {
    expect(voteLevel(3, 3)).toBe("high");
    expect(voteLevel(5, 5)).toBe("high");
    expect(voteLevel(2, 2)).toBe("medium");
    expect(voteLevel(4, 5)).toBe("medium");
    expect(voteLevel(3, 5)).toBe("low");
    expect(voteLevel(1, 1)).toBe("low");
  });

  it("reads the number of runs and the temperature from the environment, within limits", () => {
    expect(triageVotes({})).toBe(3);
    expect(triageVotes({ TRIAGE_VOTES: "1" })).toBe(1);
    expect(triageVotes({ TRIAGE_VOTES: "9" })).toBe(5);
    expect(triageVotes({ TRIAGE_VOTES: "x" })).toBe(3);
    expect(voteTemperature({})).toBe(0.7);
    expect(voteTemperature({ TRIAGE_VOTE_TEMPERATURE: "1" })).toBe(1);
  });
});

const row = (id: string, gold: string, votes: (string | null)[]): TriageRow => {
  const v = majorityVote(votes);
  return { id, split: "holdout", lang: "en", source: "synthetic", gold, also_ok: [], gold_checked: false, ai: v?.category ?? null, ai_votes: votes, nb: "Other", majority: "Other" };
};

describe("voteCalibration", () => {
  const A = "Fees or overcharging";
  const B = "Handling of client money";
  const rows = [
    row("1", A, [A, A, A]),
    row("2", A, [A, A, A]),
    row("3", B, [A, A, A]),
    row("4", A, [A, B, A]),
    row("5", B, [A, B, A]),
    row("6", B, [B, A, "Other"]),
    row("7", A, [B, A, A]),
  ];
  it("gives accuracy at each confidence level", () => {
    const c = voteCalibration(rows)!;
    expect(c.n).toBe(7);
    expect(c.runs).toBe(3);
    const high = c.levels.find((l) => l.level === "high")!;
    const medium = c.levels.find((l) => l.level === "medium")!;
    const low = c.levels.find((l) => l.level === "low")!;
    expect([high.accuracy.k, high.n]).toEqual([2, 3]);
    expect([medium.accuracy.k, medium.n]).toEqual([2, 3]);
    expect([low.accuracy.k, low.n]).toEqual([1, 1]);
    expect(high.share).toBeCloseTo(3 / 7);
  });

  it("compares the majority with the first run alone", () => {
    const c = voteCalibration(rows)!;
    expect(c.majority.k).toBe(5);
    // First runs: A,A,A,A,A,B,B against gold A,A,B,A,B,B,A: right on 1,2,4,6.
    expect(c.first_run.k).toBe(4);
  });

  it("measures calibration error against the share of runs that agreed", () => {
    const perfect = [row("a", A, [A, A, A]), row("b", A, [A, A, A]), row("c", A, [A, A, B]), row("d", B, [A, B, B]), row("e", B, [A, A, B])];
    const c = voteCalibration(perfect)!;
    // 3/3: 2 of 2 right (error 0); 2/3: 2 of 3 right (error 0).
    expect(c.ece).toBeCloseTo(0);
    expect(c.ordered).toBe(true);
  });

  it("is null when no voting runs exist", () => {
    expect(voteCalibration([{ ...row("x", A, [A]), ai_votes: undefined }])).toBeNull();
  });
});

describe("logistic regression", () => {
  // Three clusters in 4 dimensions, fixed points (no randomness).
  const centres = { a: [1, 0, 0, 0], b: [0, 1, 0, 0], c: [0, 0, 1, 0] } as Record<string, number[]>;
  const jitter = [
    [0.1, -0.05, 0.02, 0.1],
    [-0.08, 0.06, -0.03, -0.1],
    [0.03, 0.09, 0.07, 0.02],
    [-0.02, -0.07, 0.05, -0.04],
  ];
  const X: number[][] = [];
  const y: string[] = [];
  for (const [l, c] of Object.entries(centres)) for (const j of jitter) {
    X.push(c.map((v, i) => v + j[i]));
    y.push(l);
  }
  const labels = ["a", "b", "c", "d"];

  it("separates clearly separate groups", () => {
    const m = trainLogReg(X, y, labels, { lambda: 0.01 });
    expect(predictLogReg(m, [0.9, 0.1, 0, 0])).toBe("a");
    expect(predictLogReg(m, [0, 0.1, 0.95, 0])).toBe("c");
    const p = probaLogReg(m, [0, 1, 0, 0]);
    expect(p.reduce((a, x) => a + x, 0)).toBeCloseTo(1);
    expect(p[1]).toBeGreaterThan(0.5);
  });

  it("chooses lambda the same way every time", () => {
    const a = chooseLambda(X, y, labels, [0.01, 1], 3);
    const b = chooseLambda(X, y, labels, [0.01, 1], 3);
    expect(a).toEqual(b);
    expect([0.01, 1]).toContain(a.lambda);
  });
});

describe("embeddingPredictions", () => {
  const cats = ["Fees or overcharging", "Handling of client money"];
  const mk = (id: string, split: "dev" | "holdout", cat: string, text: string): TriageCase => ({ id, split, lang: "en", source: "synthetic", text, gold: { category: cat, also_ok: [] } });
  const cases: TriageCase[] = [];
  for (let i = 0; i < 12; i++) cases.push(mk(`d${i}`, "dev", cats[i % 2], `dev ${i}`));
  cases.push(mk("h1", "holdout", cats[0], "held fees"), mk("h2", "holdout", cats[1], "held money"), mk("h3", "holdout", cats[1], "changed text"));
  const v = (c: TriageCase) => (c.gold.category === cats[0] ? [1, 0.1 * (c.id.length % 3)] : [0.1, 1]);
  const emb: TriageEmbeddings = {
    model: "test",
    vectors: Object.fromEntries(cases.map((c) => [c.id, { h: c.id === "h3" ? "stale000" : textHash(c.text), v: v(c) }])),
  };

  it("trains on dev cases and predicts the held-back ones", () => {
    const r = embeddingPredictions(cases, cats, emb);
    expect(r.trained_on).toBe(12);
    expect(r.predictions.get("h1")).toBe(cats[0]);
    expect(r.predictions.get("h2")).toBe(cats[1]);
    expect(r.predictions.get("d0")).toBeNull();
  });

  it("leaves out a case whose text changed since it was embedded", () => {
    expect(embeddingPredictions(cases, cats, emb).predictions.get("h3")).toBeNull();
  });

  it("gives nothing without embeddings, and the method then has no score", () => {
    const r = embeddingPredictions(cases, cats, null);
    expect([...r.predictions.values()].every((x) => x === null)).toBe(true);
    const rows: TriageRow[] = [{ id: "h1", split: "holdout", lang: "en", source: "synthetic", gold: cats[0], also_ok: [], gold_checked: false, ai: null, nb: cats[0], majority: cats[0], emb: null }];
    expect(methodMetrics(rows, "emb", cats).n).toBe(0);
  });

  it("hashes text stably", () => {
    expect(textHash("abc")).toBe(textHash("abc"));
    expect(textHash("abc")).not.toBe(textHash("abd"));
    expect(textHash("abc")).toMatch(/^[0-9a-f]{8}$/);
  });
});
