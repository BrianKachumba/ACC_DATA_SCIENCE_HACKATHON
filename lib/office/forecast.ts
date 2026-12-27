// "How likely are we to miss deadlines?" The office's real backlog, played forward 1,000 times.
//
// Each run draws how long every open case will still take, new complaints arrive at the ACC's real
// rate, and each officer works through their own cases on working days, urgent and soonest due
// first, except when they are away. A case is late if it is not finished by its due date.
// Two situations are compared on the same draws (the same cases take the same time in both), so a
// difference between them comes from the decision, not from luck.
//
// Only the backlog, the due dates, the leave and the arrival rate are real. How many hours a case
// takes, and how many hours a day officers have for casework, are assumptions shown with every
// answer until the ACC can measure them.
import { rng } from "@/lib/sim/queue";
import type { OpenCase, StaffMember } from "./planner";

export type Assumptions = {
  /** Mean officer hours to take one complaint from arrival to an outcome. */
  hoursPerCase: number;
  /** Hours a working day each officer has for casework. */
  hoursPerDay: number;
  /** New complaints per calendar day: 147 from 1 July to 30 September 2026. */
  arrivalsPerDay: number;
  urgentShare: number;
  dueDays: number;
  /** Mean days a party takes to answer when a case is waiting for them. */
  waitDays: number;
};
export const DEFAULT_ASSUMPTIONS: Assumptions = { hoursPerCase: 4, hoursPerDay: 3, arrivalsPerDay: 147 / 92, urgentShare: 0.25, dueDays: 30, waitDays: 9 };
/** Share of the work still to do, by status. */
export const LEFT: Record<string, number> = { submitted: 1, under_review: 0.6, info_requested: 0.6, advocate_notified: 0.4 };

export type Scenario = {
  away?: { staffId: string; from: string; to: string }[];
  /** Case id → officer id, e.g. from a plan. */
  reassign?: Record<string, string>;
  extraOfficers?: number;
  arrivalFactor?: number;
};
export type Forecast = {
  runs: number;
  days: number;
  /** Chance that at least one case that is on time today finishes late. */
  anyLate: number;
  /** Cases on time today that finish late: average and the middle 80% of runs. */
  late: { mean: number; low: number; high: number };
  /** Already overdue today: counted apart, because nothing can make them on time. */
  alreadyLate: number;
  /** New complaints arriving in the period that will be late or still waiting past their due date. */
  newLate: number;
  risk: { caseId: string; reference: string; pLate: number }[];
  /** Work waiting divided by hours available over the period. Above 1 the office falls behind. */
  pressure: number;
};

const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const quant = (xs: number[], q: number) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length ? s[Math.min(s.length - 1, Math.floor(q * s.length))] : 0;
};
// Work per case varies a lot: a gamma with shape 2 (sum of two exponentials) has a long right tail.
const gamma2 = (r: () => number, mean: number) => ((-Math.log(1 - r()) - Math.log(1 - r())) * mean) / 2;

export function forecast(staff: StaffMember[], cases: OpenCase[], today: string, opts: { days?: number; runs?: number; seed?: number; scenario?: Scenario; assume?: Partial<Assumptions> } = {}): Forecast {
  const a = { ...DEFAULT_ASSUMPTIONS, ...opts.assume };
  const days = opts.days ?? 90;
  const runs = opts.runs ?? 1000;
  const sc = opts.scenario ?? {};
  const people = [...staff.filter((s) => s.role === "officer").map((s) => s.id), ...Array.from({ length: sc.extraOfficers ?? 0 }, (_, i) => `extra-${i}`)];
  const t0 = Date.parse(today);
  const cal = Array.from({ length: days }, (_, d) => iso(t0 + d * DAY));
  const working = cal.map((d) => ![0, 6].includes(new Date(d).getUTCDay()));
  const away = new Map(people.map((id) => [id, [...(staff.find((s) => s.id === id)?.away ?? []), ...(sc.away ?? []).filter((x) => x.staffId === id)]]));
  const here = new Map(people.map((id) => [id, cal.map((d, k) => working[k] && !away.get(id)!.some((x) => x.from <= d && d <= x.to))]));

  const dueIndex = (due: string | null) => (due ? Math.round((Date.parse(due) - t0) / DAY) : a.dueDays);
  const overdueNow = cases.map((c) => !!c.due && c.due < today && c.status !== "info_requested");
  const lateCount = cases.map(() => 0);
  const lateTotals: number[] = [];
  let newLate = 0;
  const lambda = a.arrivalsPerDay * (sc.arrivalFactor ?? 1);

  type Job = { k: number; owner: string | null; left: number; due: number; urgent: boolean; ready: number };
  for (let run = 0; run < runs; run++) {
    const seed = (opts.seed ?? 1) * 100_003 + run;
    const jobs: Job[] = cases.map((c, k) => {
      // One generator per case and run, so a case takes the same time in every scenario compared.
      const r = rng(seed * 31 + k * 7919);
      const waiting = c.status === "info_requested" || c.status === "advocate_notified";
      const wait = waiting ? Math.round(-Math.log(1 - r()) * a.waitDays) : 0;
      const owner = sc.reassign?.[c.id] ?? c.assigned;
      // The clock stops while the ACC waits for the complainant.
      const due = dueIndex(c.due) + (c.status === "info_requested" ? wait : 0);
      return { k, owner: owner && people.includes(owner) ? owner : null, left: gamma2(r, a.hoursPerCase) * (LEFT[c.status] ?? 1), due, urgent: c.urgency === "high", ready: wait };
    });
    const r = rng(seed * 17 + 5);
    const queue = new Map<string, Job[]>(people.map((p) => [p, []]));
    const loose: Job[] = [];
    for (const j of jobs) (j.owner ? queue.get(j.owner)! : loose).push(j);
    const finished = new Map<number, number>();
    let k = cases.length;
    const fresh: { due: number; k: number }[] = [];
    for (let d = 0; d < days; d++) {
      // Arrivals (Poisson), on any day of the week.
      const u = r();
      let pmf = Math.exp(-lambda);
      let cdf = pmf;
      let n = 0;
      while (u > cdf && n < 50) {
        n++;
        pmf *= lambda / n;
        cdf += pmf;
      }
      for (let i = 0; i < n; i++) {
        const j: Job = { k: k++, owner: null, left: gamma2(r, a.hoursPerCase), due: d + a.dueDays, urgent: r() < a.urgentShare, ready: d };
        fresh.push({ due: j.due, k: j.k });
        loose.push(j);
      }
      if (!working[d]) continue;
      // New and unassigned cases go to whoever is here with the fewest cases.
      while (loose.length) {
        const free = people.filter((id) => here.get(id)![d]);
        if (!free.length) break;
        free.sort((x, y) => queue.get(x)!.length - queue.get(y)!.length);
        queue.get(free[0])!.push(loose.shift()!);
      }
      for (const id of people) {
        if (!here.get(id)![d]) continue;
        const q = queue.get(id)!;
        q.sort((x, y) => Number(y.urgent) - Number(x.urgent) || x.due - y.due || x.k - y.k);
        let h = a.hoursPerDay;
        for (let i = 0; i < q.length && h > 0; ) {
          if (q[i].ready > d) {
            i++;
            continue;
          }
          const used = Math.min(h, q[i].left);
          q[i].left -= used;
          h -= used;
          if (q[i].left <= 1e-9) finished.set(q.splice(i, 1)[0].k, d);
          else i++;
        }
      }
    }
    let total = 0;
    jobs.forEach((j) => {
      if (overdueNow[j.k]) return;
      const f = finished.get(j.k);
      const late = f === undefined ? j.due < days : f > j.due;
      if (late) {
        lateCount[j.k]++;
        total++;
      }
    });
    lateTotals.push(total);
    newLate += fresh.filter((x) => (finished.get(x.k) === undefined ? x.due < days : finished.get(x.k)! > x.due)).length;
  }
  const hours = people.reduce((s, id) => s + here.get(id)!.filter(Boolean).length * a.hoursPerDay, 0);
  const demand = cases.reduce((s, c) => s + a.hoursPerCase * (LEFT[c.status] ?? 1), 0) + lambda * days * a.hoursPerCase;
  return {
    runs,
    days,
    anyLate: lateTotals.filter((x) => x > 0).length / runs,
    late: { mean: lateTotals.reduce((x, y) => x + y, 0) / runs, low: quant(lateTotals, 0.1), high: quant(lateTotals, 0.9) },
    alreadyLate: overdueNow.filter(Boolean).length,
    newLate: newLate / runs,
    risk: cases.map((c, k) => ({ caseId: c.id, reference: c.reference, pLate: lateCount[k] / runs, k })).filter((x) => !overdueNow[x.k]).map(({ caseId, reference, pLate }) => ({ caseId, reference, pLate })).sort((x, y) => y.pLate - x.pLate),
    pressure: hours ? demand / hours : Infinity,
  };
}
