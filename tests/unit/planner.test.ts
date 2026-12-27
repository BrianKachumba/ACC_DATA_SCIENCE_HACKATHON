import { describe, expect, it } from "vitest";
import * as fc from "fast-check";
import { STRATEGY, brokenRules, checkPlan, daysAway, solvePlan, type OpenCase, type StaffMember, type Strategy } from "@/lib/office/planner";
import { maxPlaceable, scenario } from "@/lib/evals/planner-bench";
import { forecast } from "@/lib/office/forecast";
import { makeOffice } from "@/lib/evals/office-fixture";

const T = "2026-12-28";
const S = (id: string, x: Partial<StaffMember> = {}): StaffMember => ({ id, name: id, role: "officer", languages: ["en"], categories: [], maxOpen: 3, senior: false, away: [], conflicts: [], ...x });
const C = (id: string, x: Partial<OpenCase> = {}): OpenCase => ({ id, reference: id, category: null, urgency: "medium", due: "2027-01-10", status: "under_review", language: "en", lsk: null, assigned: null, needsSenior: false, ...x });

/** Every possible way to place the cases, scored with the same costs: the slow but certain answer. */
function bruteForce(staff: StaffMember[], cases: OpenCase[], strategy: Strategy): number {
  const w = STRATEGY[strategy];
  let best = Infinity;
  const go = (i: number, load: Map<string, number>, cost: number) => {
    if (cost >= best) return;
    if (i === cases.length) return void (best = cost);
    const c = cases[i];
    go(i + 1, load, cost + 100_000 + (c.urgency === "high" ? 2000 : c.urgency === "medium" ? 1000 : 0));
    for (const s of staff) {
      const k = (load.get(s.id) ?? 0) + 1;
      if (k > s.maxOpen || brokenRules(s, c, T).length) continue;
      const pair = (c.assigned && c.assigned !== s.id ? w.move : 0) + (c.category && s.categories.includes(c.category) ? 0 : w.skill) + (c.urgency === "high" && !s.senior ? 2 : 0);
      go(i + 1, new Map(load).set(s.id, k), cost + pair + Math.round((w.load * (2 * k - 1) * 10) / s.maxOpen));
    }
  };
  go(0, new Map(), 0);
  return best;
}

describe("caseload planner", () => {
  it("finds the best possible plan (checked against trying every combination)", () => {
    const staff = fc.array(fc.record({ sw: fc.boolean(), senior: fc.boolean(), max: fc.integer({ min: 1, max: 3 }), cat: fc.boolean(), conflict: fc.boolean() }), { minLength: 1, maxLength: 3 });
    const cases = fc.array(fc.record({ sw: fc.boolean(), senior: fc.boolean(), cat: fc.boolean(), at: fc.integer({ min: -1, max: 2 }), u: fc.constantFrom("high", "medium", "low" as const) }), { minLength: 1, maxLength: 5 });
    fc.assert(
      fc.property(staff, cases, fc.constantFrom("balanced", "few_moves", "experience" as const), (ss, cs, strategy) => {
        const st = ss.map((s, i) => S(`s${i}`, { languages: s.sw ? ["en", "sw"] : ["en"], senior: s.senior, maxOpen: s.max, categories: s.cat ? ["X"] : [], conflicts: s.conflict ? ["L"] : [] }));
        const ca = cs.map((c, i) => C(`c${i}`, { language: c.sw ? "sw" : "en", needsSenior: c.senior, category: c.cat ? "X" : "Y", lsk: i % 2 ? "L" : null, assigned: st[c.at]?.id ?? null, urgency: c.u }));
        const pool = new Set(ca.map((c) => c.id));
        const plan = solvePlan(st, ca, pool, T, strategy);
        expect(plan.cost).toBe(bruteForce(st, ca, strategy));
        expect(checkPlan(st, ca, pool, plan.assignments, T)).toEqual([]);
      }),
      { numRuns: 150 },
    );
  });
  it("places every case that can be placed, in tight offices", () => {
    for (let k = 1; k <= 40; k++) {
      const { staff, open, pool, today } = scenario(k);
      const p = solvePlan(staff, open, pool, today);
      expect(p.assignments.length).toBe(maxPlaceable(staff, open, pool, today));
      expect(p.assignments.length + p.unplaced.length).toBe(pool.size);
    }
  });
  it("applies each hard rule and says which one", () => {
    expect(brokenRules(S("a", { conflicts: ["L1"] }), C("c", { lsk: "L1" }), T)).toEqual(["conflict"]);
    expect(brokenRules(S("a"), C("c", { language: "sw" }), T)).toEqual(["language"]);
    expect(brokenRules(S("a"), C("c", { needsSenior: true }), T)).toEqual(["senior"]);
    expect(brokenRules(S("a", { away: [{ from: "2027-01-02", to: "2027-01-08" }] }), C("c"), T)).toEqual(["away"]);
    expect(brokenRules(S("a", { away: [{ from: "2027-01-02", to: "2027-01-03" }] }), C("c"), T)).toEqual([]); // two days: fine
    // a week off is too long for a case due in 13 days, but not for one due in 28
    expect(brokenRules(S("a", { away: [{ from: "2027-01-04", to: "2027-01-10" }] }), C("c", { due: "2027-01-25" }), T)).toEqual([]);
    expect(brokenRules(S("a", { away: [{ from: "2027-03-01", to: "2027-03-31" }] }), C("c"), T)).toEqual([]); // after it is due
    expect(daysAway({ away: [{ from: "2026-12-20", to: "2026-12-29" }] }, T, "2027-01-10")).toBe(2);
  });
  it("the independent check catches a plan over the limit", () => {
    const st = [S("a", { maxOpen: 1 })];
    const cs = [C("x", { assigned: "a" }), C("y")];
    expect(checkPlan(st, cs, new Set(["y"]), [{ caseId: "y", to: "a" }], T)).toEqual([{ reference: "y", name: "a", rule: "limit" }]);
  });
});

describe("deadline forecast", () => {
  const st = makeOffice(5);
  const open = st.cases.filter((c) => c.open);
  it("is the same for the same seed, and a change compares like with like", () => {
    const a = forecast(st.staff, open, st.today, { runs: 100 });
    expect(forecast(st.staff, open, st.today, { runs: 100 })).toEqual(a);
    expect(forecast(st.staff, open, st.today, { runs: 100, scenario: {} })).toEqual(a);
  });
  it("more officers never make it worse; losing one never makes it better", () => {
    const f = (x: object) => forecast(st.staff, open, st.today, { runs: 200, scenario: x }).late.mean;
    expect(f({ extraOfficers: 3 })).toBeLessThanOrEqual(f({}));
    expect(f({ away: [{ staffId: "s1", from: st.today, to: "2027-03-31" }] })).toBeGreaterThanOrEqual(f({}));
  });
  it("counts cases already overdue apart", () => {
    const f = forecast(st.staff, open, st.today, { runs: 50 });
    const over = open.filter((c) => c.due! < st.today && c.status !== "info_requested");
    expect(f.alreadyLate).toBe(over.length);
    expect(f.risk.some((r) => over.some((c) => c.id === r.caseId))).toBe(false);
  });
});
