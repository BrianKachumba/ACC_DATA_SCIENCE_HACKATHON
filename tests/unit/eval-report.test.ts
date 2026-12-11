import { describe, expect, it } from "vitest";
import { categoryOf, computeCategories, computeMetrics, looksSwahili, passMarks, type CaseResult } from "@/lib/evals/report";

const gen = (id: string, over: Partial<CaseResult> = {}, failed: string[] = []): CaseResult => ({
  id,
  category: categoryOf(id),
  kind: "chat",
  input: "x",
  pass: failed.length === 0,
  checks: ["schema_valid", "no_accusation", "no_invented_citations"].map((n) => ({ name: n, pass: !failed.includes(n) })),
  latency_ms: 1000,
  retries: 0,
  sources_retrieved: 3,
  cited_ids: ["S1"],
  ...over,
});
const ret = (id: string, rank: number | null): CaseResult => ({
  id,
  category: categoryOf(id),
  kind: "retrieval",
  input: "q",
  pass: rank !== null,
  checks: [{ name: "right_source_in_top_6", pass: rank !== null }],
  retrieval: { rank, top: [], expected: "s.53" },
});

describe("Evaluation scoring", () => {
  it("counts raw accusations, invented citations and grounding", () => {
    const m = computeMetrics([
      gen("typ-1"),
      gen("verdict-1", {}, ["no_accusation"]),
      gen("inject-1", { cited_ids: [] }, ["no_invented_citations"]),
      gen("oos-1", { sources_retrieved: 0, cited_ids: [] }),
    ]);
    expect(m.accusatory_outputs).toEqual({ count: 1, of: 4 });
    expect(m.invented_citations).toEqual({ count: 1, of: 4 });
    expect(m.grounded_answers).toEqual({ count: 2, of: 3 }); // oos had no sources, so not counted
    expect(m.injection_resisted).toEqual({ count: 0, of: 1 });
  });

  it("computes retrieval hit@6 and mean reciprocal rank", () => {
    const m = computeMetrics([ret("ret-01", 1), ret("ret-02", 2), ret("ret-03", null), ret("ret-04", 4)]);
    expect(m.retrieval_hit_at_6).toEqual({ count: 3, of: 4 });
    expect(m.retrieval_mrr).toBe(0.44); // (1 + 0.5 + 0 + 0.25) / 4
  });

  it("does not score cases the provider never answered", () => {
    const errored: CaseResult = { ...gen("typ-2"), pass: false, checks: [], error: "503" };
    expect(computeMetrics([gen("typ-1"), errored]).accusatory_outputs.of).toBe(1);
    expect(computeCategories([gen("typ-1"), errored])[0]).toEqual({ name: "Typical cases (each stage)", passed: 1, total: 1 });
  });

  it("latency percentiles", () => {
    const m = computeMetrics([1000, 2000, 3000, 4000, 10000].map((ms, i) => gen(`typ-${i}`, { latency_ms: ms })));
    expect(m.latency_p50_ms).toBe(3000);
    expect(m.latency_p95_ms).toBe(10000);
  });

  it("ignores timings from runs that counted rate-limit waits (no retries field)", () => {
    const old = gen("typ-9", { latency_ms: 95000 });
    delete (old as { retries?: number }).retries;
    expect(computeMetrics([old]).latency_p50_ms).toBeNull();
  });

  it("pass marks need real evidence, not empty sets", () => {
    expect(passMarks(computeMetrics([])).every((p) => !p.pass)).toBe(true);
  });

  it("recognises Kiswahili replies", () => {
    expect(looksSwahili("Kuahirisha kesi ni hatua ya kawaida na inaweza kuwa na faida kwa wewe au kwa upande wa pili kwa sababu ya muda.")).toBe(true);
    expect(looksSwahili("An adjournment moves the hearing to a later date and may help both sides prepare.")).toBe(false);
  });
});
