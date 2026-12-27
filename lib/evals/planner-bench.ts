// How good is the caseload planner? 200 made-up offices, each with someone going on leave, tight
// case limits, languages, senior-only cases and conflicts of interest. Checked independently:
// rules broken (by code that is not the solver), and whether every case that could be placed was,
// against the largest possible matching worked out separately. Compared with what people do by
// hand: give it to the first person free, or to whoever has the least.
import { brokenRules, checkPlan, solvePlan, type OpenCase, type StaffMember } from "@/lib/office/planner";
import { rng } from "@/lib/sim/queue";
import { makeOffice } from "./office-fixture";
import { rate } from "./stats";

export function scenario(seed: number) {
  const r = rng(seed * 101 + 7);
  const st = makeOffice(seed, { cases: 30 + Math.floor(r() * 40), officers: 3 + Math.floor(r() * 5) });
  const lsks = [...new Set(st.cases.map((c) => c.lsk).filter(Boolean))] as string[];
  const staff: StaffMember[] = st.staff.map((s) => (s.role !== "officer" ? s : { ...s, languages: r() < 0.5 ? ["en", "sw"] : ["en"], senior: r() < 0.35, maxOpen: 9 + Math.floor(r() * 10), conflicts: lsks.filter(() => r() < 0.12), away: r() < 0.15 ? [{ from: "2027-01-02", to: "2027-01-20" }] : [] }));
  const open: OpenCase[] = st.cases.filter((c) => c.open).map((c) => ({ ...c, needsSenior: r() < 0.12 }));
  const officers = staff.filter((s) => s.role === "officer");
  const leaver = officers[Math.floor(r() * officers.length)];
  const people = staff.map((s) => (s.id === leaver.id ? { ...s, away: [...s.away, { from: "2027-01-04", to: "2027-01-22" }] } : s));
  const pool = new Set(open.filter((c) => c.assigned === leaver.id || !c.assigned).map((c) => c.id));
  return { staff: people, open, pool, today: st.today };
}

/** Largest number of cases that can be placed: bipartite matching with limits (Kuhn), independent of the solver. */
export function maxPlaceable(staff: StaffMember[], open: OpenCase[], pool: Set<string>, today: string): number {
  const people = staff.filter((s) => s.role === "officer");
  const seats = people.flatMap((s) => Array.from({ length: Math.max(0, s.maxOpen - open.filter((c) => c.assigned === s.id && !pool.has(c.id)).length) }, () => s));
  const cs = open.filter((c) => pool.has(c.id));
  const seatOf = new Array(seats.length).fill(-1);
  const adj = cs.map((c) => seats.map((s, i) => (brokenRules(s, c, today).length ? -1 : i)).filter((i) => i >= 0));
  const tryCase = (i: number, seen: Set<number>): boolean => {
    for (const s of adj[i]) {
      if (seen.has(s)) continue;
      seen.add(s);
      if (seatOf[s] < 0 || tryCase(seatOf[s], seen)) {
        seatOf[s] = i;
        return true;
      }
    }
    return false;
  };
  return cs.reduce((n, _, i) => n + (tryCase(i, new Set()) ? 1 : 0), 0);
}

export function plannerBenchmark(n = 200) {
  let cases = 0, placeable = 0, placed = 0, broken = 0, incomplete = 0;
  const base = { first: { moves: 0, broken: 0 }, least: { moves: 0, broken: 0 } };
  for (let k = 1; k <= n; k++) {
    const { staff, open, pool, today } = scenario(k);
    const best = maxPlaceable(staff, open, pool, today);
    const plan = solvePlan(staff, open, pool, today);
    cases += pool.size;
    placeable += best;
    placed += plan.assignments.length;
    if (plan.assignments.length !== best) incomplete++;
    broken += checkPlan(staff, open, pool, plan.assignments, today).length;
    const people = staff.filter((s) => s.role === "officer");
    for (const how of ["first", "least"] as const) {
      const load = new Map(people.map((s) => [s.id, open.filter((c) => c.assigned === s.id && !pool.has(c.id)).length]));
      const here = (s: StaffMember) => !s.away.some((a) => a.from <= "2027-01-04" && "2027-01-04" <= a.to);
      const moves = open.filter((c) => pool.has(c.id)).map((c) => {
        const free = people.filter((s) => here(s) && load.get(s.id)! < s.maxOpen);
        const from = free.length ? free : people.filter(here).length ? people.filter(here) : people;
        const to = how === "first" ? from[0] : [...from].sort((a, b) => load.get(a.id)! - load.get(b.id)!)[0];
        load.set(to.id, load.get(to.id)! + 1);
        return { caseId: c.id, to: to.id };
      });
      base[how].moves += moves.length;
      base[how].broken += new Set(checkPlan(staff, open, pool, moves, today).map((b) => b.reference)).size;
    }
  }
  return { offices: n, cases, placeable, placed: rate(placed, placeable), rulesBroken: broken, officesNotFullyPlaced: incomplete, firstFree: rate(base.first.broken, base.first.moves), leastLoaded: rate(base.least.broken, base.least.moves) };
}
