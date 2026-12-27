// The caseload planner: who should take which complaint. An exact solver, not an AI.
//
// Hard rules can never be broken: a conflict of interest, leave, language, a case that needs a
// senior officer, and each officer's case limit. Among the plans that keep every rule it finds the
// cheapest one, where cost is what a supervisor would weigh: keep cases with the officer who knows
// them, even out the load, and use experience in the category. It is solved as a minimum-cost
// flow with a rising cost for each extra case an officer holds, so the answer is provably the best
// plan, not a guess (tests/unit/planner.test.ts checks it against trying every combination).
// The AI can only choose between plans this solver returned, and explain them.

export type StaffMember = {
  id: string;
  name: string;
  role: "officer" | "supervisor";
  languages: string[];
  categories: string[];
  maxOpen: number;
  senior: boolean;
  away: { from: string; to: string }[];
  /** LSK numbers of advocates this person must not deal with. */
  conflicts: string[];
};
export type OpenCase = {
  id: string;
  reference: string;
  category: string | null;
  urgency: "low" | "medium" | "high";
  /** Effective due date (the pause while waiting for the complainant already counted). */
  due: string | null;
  status: string;
  language: "en" | "sw";
  lsk: string | null;
  assigned: string | null;
  needsSenior: boolean;
};

export type RuleBreak = "conflict" | "away" | "language" | "senior" | "limit";
export const RULE_TEXT: Record<RuleBreak, string> = {
  conflict: "has a conflict of interest with this advocate",
  away: "is away for too much of the time this case has left",
  language: "does not work in Kiswahili",
  senior: "is not a senior officer, and this case needs one",
  limit: "is at their case limit",
};

const DAY = 86_400_000;
const addDays = (iso: string, n: number) => new Date(Date.parse(iso) + n * DAY).toISOString().slice(0, 10);
/** A case needs its officer from today until it is due, and for at least two weeks if that is sooner or past. */
export function neededUntil(c: Pick<OpenCase, "due">, today: string): string {
  const min = addDays(today, 14);
  return c.due && c.due > min ? c.due : min;
}
/** Days away inside the time the case needs work. */
export function daysAway(s: Pick<StaffMember, "away">, from: string, to: string): number {
  let n = 0;
  for (const a of s.away) {
    const lo = a.from > from ? a.from : from;
    const hi = a.to < to ? a.to : to;
    if (lo <= hi) n += Math.round((Date.parse(hi) - Date.parse(lo)) / DAY) + 1;
  }
  return n;
}

/**
 * Too long away for this case: more than 2 days, and more than a third of the time it has left. So
 * a week off moves a case due next week, but not one due in a month that can simply wait.
 */
export function tooLongAway(s: Pick<StaffMember, "away">, c: Pick<OpenCase, "due">, today: string): boolean {
  const until = neededUntil(c, today);
  const off = daysAway(s, today, until);
  return off > 2 && off > ((Date.parse(until) - Date.parse(today)) / DAY + 1) / 3;
}

/** The hard rules for one officer and one case (the case limit is checked across the whole plan). */
export function brokenRules(s: StaffMember, c: OpenCase, today: string): RuleBreak[] {
  const out: RuleBreak[] = [];
  if (c.lsk && s.conflicts.includes(c.lsk)) out.push("conflict");
  if (tooLongAway(s, c, today)) out.push("away");
  if (c.language === "sw" && !s.languages.includes("sw")) out.push("language");
  if (c.needsSenior && !s.senior) out.push("senior");
  return out;
}

export type Strategy = "balanced" | "few_moves" | "experience";
export const STRATEGY: Record<Strategy, { label: string; move: number; load: number; skill: number }> = {
  balanced: { label: "Even out the load", move: 12, load: 10, skill: 6 },
  few_moves: { label: "Move as few cases as possible", move: 120, load: 3, skill: 3 },
  experience: { label: "Match experience", move: 12, load: 4, skill: 40 },
};

export type Assignment = { caseId: string; reference: string; from: string | null; to: string; why: string[] };
export type Plan = {
  strategy: Strategy;
  assignments: Assignment[];
  /** Cases with no officer who fits, and the rule that rules out each one. */
  unplaced: { caseId: string; reference: string; reasons: { staffId: string; name: string; rules: RuleBreak[] }[] }[];
  load: { staffId: string; name: string; before: number; after: number; limit: number }[];
  moves: number;
  cost: number;
};

function pairCost(s: StaffMember, c: OpenCase, w: (typeof STRATEGY)[Strategy]): number {
  return (c.assigned && c.assigned !== s.id ? w.move : 0) + (c.category && s.categories.includes(c.category) ? 0 : w.skill) + (c.urgency === "high" && !s.senior ? 2 : 0);
}
/** Cost of the k-th case an officer holds, as a share of their limit: rises, so load evens out. */
const slotCost = (k: number, limit: number, w: (typeof STRATEGY)[Strategy]) => Math.round((w.load * (2 * k - 1) * 10) / Math.max(1, limit));
const UNPLACED = 100_000;
const unplacedCost = (c: OpenCase) => UNPLACED + (c.urgency === "high" ? 2000 : c.urgency === "medium" ? 1000 : 0);

/**
 * Best plan for the cases in `pool`. Every other open case stays where it is and counts towards
 * its officer's load.
 */
export function solvePlan(staff: StaffMember[], cases: OpenCase[], pool: Set<string>, today: string, strategy: Strategy = "balanced"): Plan {
  const w = STRATEGY[strategy];
  const people = staff.filter((s) => s.role === "officer");
  const move = cases.filter((c) => pool.has(c.id));
  const base = new Map(people.map((s) => [s.id, cases.filter((c) => c.assigned === s.id && !pool.has(c.id)).length]));

  // Nodes: 0 source, 1..C cases, C+1..C+P people, last sink. Edges carry capacity and cost.
  const C = move.length;
  const P = people.length;
  const sink = C + P + 1;
  type Edge = { to: number; cap: number; cost: number; rev: number };
  const g: Edge[][] = Array.from({ length: sink + 1 }, () => []);
  const edge = (a: number, b: number, cap: number, cost: number) => {
    g[a].push({ to: b, cap, cost, rev: g[b].length });
    g[b].push({ to: a, cap: 0, cost: -cost, rev: g[a].length - 1 });
  };
  const rules = move.map((c) => people.map((s) => brokenRules(s, c, today)));
  move.forEach((c, i) => {
    edge(0, 1 + i, 1, 0);
    people.forEach((s, j) => rules[i][j].length === 0 && edge(1 + i, 1 + C + j, 1, pairCost(s, c, w)));
    edge(1 + i, sink, 1, unplacedCost(c));
  });
  people.forEach((s, j) => {
    for (let k = (base.get(s.id) ?? 0) + 1; k <= s.maxOpen; k++) edge(1 + C + j, sink, 1, slotCost(k, s.maxOpen, w));
  });

  // Successive shortest paths (Bellman-Ford queue, because residual edges have negative costs).
  let cost = 0;
  for (let f = 0; f < C; f++) {
    const dist = new Array(sink + 1).fill(Infinity);
    const inQ = new Array(sink + 1).fill(false);
    const prev: ([number, number] | null)[] = new Array(sink + 1).fill(null);
    dist[0] = 0;
    const q = [0];
    while (q.length) {
      const u = q.shift()!;
      inQ[u] = false;
      g[u].forEach((e, i) => {
        if (e.cap > 0 && dist[u] + e.cost < dist[e.to]) {
          dist[e.to] = dist[u] + e.cost;
          prev[e.to] = [u, i];
          if (!inQ[e.to]) {
            inQ[e.to] = true;
            q.push(e.to);
          }
        }
      });
    }
    if (!Number.isFinite(dist[sink])) break;
    for (let v = sink; v !== 0; ) {
      const [u, i] = prev[v]!;
      g[u][i].cap -= 1;
      g[v][g[u][i].rev].cap += 1;
      v = u;
    }
    cost += dist[sink];
  }

  const assignments: Assignment[] = [];
  const unplaced: Plan["unplaced"] = [];
  move.forEach((c, i) => {
    const used = g[1 + i].find((e) => e.to > C && e.to < sink && e.cap === 0 && g[e.to][e.rev].cap === 1);
    if (!used) {
      unplaced.push({ caseId: c.id, reference: c.reference, reasons: people.map((s, j) => ({ staffId: s.id, name: s.name, rules: rules[i][j].length ? rules[i][j] : (["limit"] as RuleBreak[]) })) });
      return;
    }
    const s = people[used.to - C - 1];
    const why: string[] = [];
    if (c.assigned === s.id) why.push("already has this case");
    if (c.category && s.categories.includes(c.category)) why.push(`works on ${c.category.toLowerCase()}`);
    if (c.language === "sw") why.push("works in Kiswahili");
    if (c.needsSenior) why.push("senior officer");
    assignments.push({ caseId: c.id, reference: c.reference, from: c.assigned, to: s.id, why });
  });
  const load = people.map((s) => ({
    staffId: s.id,
    name: s.name,
    before: cases.filter((c) => c.assigned === s.id).length,
    after: (base.get(s.id) ?? 0) + assignments.filter((a) => a.to === s.id).length,
    limit: s.maxOpen,
  }));
  return { strategy, assignments, unplaced, load, moves: assignments.filter((a) => a.from !== a.to).length, cost };
}

/** An independent check of a plan, used before showing it and again before applying it. */
export function checkPlan(staff: StaffMember[], cases: OpenCase[], pool: Set<string>, moves: { caseId: string; to: string }[], today: string): { reference: string; name: string; rule: RuleBreak }[] {
  const out: { reference: string; name: string; rule: RuleBreak }[] = [];
  const count = new Map<string, number>();
  for (const c of cases) if (c.assigned && !pool.has(c.id)) count.set(c.assigned, (count.get(c.assigned) ?? 0) + 1);
  for (const m of moves) {
    const c = cases.find((x) => x.id === m.caseId);
    const s = staff.find((x) => x.id === m.to);
    if (!c || !s) continue;
    for (const r of brokenRules(s, c, today)) out.push({ reference: c.reference, name: s.name, rule: r });
    count.set(s.id, (count.get(s.id) ?? 0) + 1);
    if (count.get(s.id)! > s.maxOpen) out.push({ reference: c.reference, name: s.name, rule: "limit" });
  }
  return out;
}
