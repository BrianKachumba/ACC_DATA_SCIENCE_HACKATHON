// What would triage change for the ACC's queue? A small, transparent simulation.
//
// Complaints arrive at random (Poisson) at the ACC's real rate. Each one needs some officer time
// before its first action (the first review). Officers have a fixed number of review hours a day.
// Two ways to pick the next complaint are compared on exactly the same arrivals and workloads:
//   FIFO     - oldest first (what a shared inbox does);
//   Triage   - complaints triage flags as urgent first, then oldest. Triage can be wrong: it flags a
//              truly urgent complaint with probability `sensitivity` and a non-urgent one with
//              probability 1 - `specificity`.
// Prioritising cannot make the queue shorter (the same work is done either way); it changes WHO
// waits. The output shows both sides: urgent complaints are reached sooner, others slightly later.
// Pure and seeded, so a run is reproducible and unit tested. All inputs are assumptions the page
// shows and lets the supervisor change; only the arrival rate comes from published ACC figures.

export type SimParams = {
  /** Complaints a day. ACC figures: 147 classified from 1 July to 30 September 2026, so 147 / 92. */
  arrivalsPerDay: number;
  /** Share of complaints that are truly urgent (money about to be lost, a court date, danger). */
  urgentShare: number;
  officers: number;
  /** Hours a day each officer spends on first reviews (the rest goes to ongoing complaints). */
  reviewHoursPerOfficerPerDay: number;
  /** Mean officer hours to review one new complaint and take a first action. */
  meanReviewHours: number;
  sensitivity: number;
  specificity: number;
  /** Working days simulated; the first `warmupDays` are left out of the results. */
  days: number;
  warmupDays: number;
  /** Days before a complaint is overdue (config/acc.json complaintDueDays; calendar days ≈ working days × 7/5). */
  dueWorkingDays: number;
  seed: number;
};

export const DEFAULT_PARAMS: SimParams = {
  arrivalsPerDay: 147 / 92,
  urgentShare: 0.25,
  officers: 2,
  reviewHoursPerOfficerPerDay: 2,
  meanReviewHours: 2.2,
  sensitivity: 0.8,
  specificity: 0.85,
  days: 260,
  warmupDays: 40,
  dueWorkingDays: 21,
  seed: 1,
};

export type PolicyResult = {
  urgentMeanWait: number;
  urgentP90Wait: number;
  otherMeanWait: number;
  allMeanWait: number;
  /** Share of complaints whose first action came after the due date. */
  overdueShare: number;
  urgentOverdueShare: number;
  /** Complaints waiting for a first review at the end. */
  endBacklog: number;
  /** Complaints waiting, day by day (for the chart). */
  backlog: number[];
};

export type SimResult = { fifo: PolicyResult; triage: PolicyResult; utilisation: number; arrivals: number };

/** Mulberry32: a tiny seeded random number generator. */
export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function poisson(r: () => number, lambda: number): number {
  const L = Math.exp(-lambda);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= r();
  } while (p > L);
  return k - 1;
}

type Job = { id: number; day: number; urgent: boolean; flagged: boolean; work: number };

/** The same arrivals and workloads for both policies (common random numbers). */
export function makeArrivals(p: SimParams): Job[] {
  const r = rng(p.seed);
  const jobs: Job[] = [];
  for (let d = 0; d < p.days; d++) {
    const n = poisson(r, p.arrivalsPerDay);
    for (let i = 0; i < n; i++) {
      const urgent = r() < p.urgentShare;
      const flagged = urgent ? r() < p.sensitivity : r() >= p.specificity;
      // Review effort varies a lot between complaints: exponential with the given mean.
      const work = -Math.log(1 - r()) * p.meanReviewHours;
      jobs.push({ id: jobs.length, day: d, urgent, flagged, work });
    }
  }
  return jobs;
}

function quantile(xs: number[], q: number): number {
  if (!xs.length) return NaN;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor(q * s.length))];
}
const mean = (xs: number[]) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : NaN);

export function runPolicy(jobs: Job[], p: SimParams, policy: "fifo" | "triage"): PolicyResult {
  const capacity = p.officers * p.reviewHoursPerOfficerPerDay;
  const queue: (Job & { left: number })[] = [];
  const waits: { job: Job; wait: number }[] = [];
  const backlog: number[] = [];
  let next = 0;
  for (let d = 0; d < p.days; d++) {
    while (next < jobs.length && jobs[next].day === d) queue.push({ ...jobs[next++], left: jobs[next - 1].work });
    if (policy === "triage") queue.sort((a, b) => Number(b.flagged) - Number(a.flagged) || a.day - b.day || a.id - b.id);
    let hours = capacity;
    while (hours > 0 && queue.length) {
      const j = queue[0];
      const used = Math.min(hours, j.left);
      j.left -= used;
      hours -= used;
      if (j.left <= 1e-9) {
        queue.shift();
        waits.push({ job: j, wait: d - j.day });
      }
    }
    backlog.push(queue.length);
  }
  const counted = waits.filter((w) => w.job.day >= p.warmupDays);
  // Complaints still waiting at the end count as overdue if they already are.
  const stillWaiting = queue.filter((j) => j.day >= p.warmupDays);
  const overdue = (w: number) => w > p.dueWorkingDays;
  const all = [...counted.map((w) => ({ urgent: w.job.urgent, wait: w.wait })), ...stillWaiting.map((j) => ({ urgent: j.urgent, wait: p.days - j.day }))];
  const urgent = all.filter((x) => x.urgent);
  const other = all.filter((x) => !x.urgent);
  return {
    urgentMeanWait: mean(urgent.map((x) => x.wait)),
    urgentP90Wait: quantile(urgent.map((x) => x.wait), 0.9),
    otherMeanWait: mean(other.map((x) => x.wait)),
    allMeanWait: mean(all.map((x) => x.wait)),
    overdueShare: all.length ? all.filter((x) => overdue(x.wait)).length / all.length : NaN,
    urgentOverdueShare: urgent.length ? urgent.filter((x) => overdue(x.wait)).length / urgent.length : NaN,
    endBacklog: queue.length,
    backlog,
  };
}

export function simulate(p: SimParams): SimResult {
  const jobs = makeArrivals(p);
  const work = jobs.reduce((a, j) => a + j.work, 0);
  return {
    fifo: runPolicy(jobs, p, "fifo"),
    triage: runPolicy(jobs, p, "triage"),
    utilisation: work / (p.days * p.officers * p.reviewHoursPerOfficerPerDay),
    arrivals: jobs.length,
  };
}

/** Many independent runs (different seeds): the mean of each number and a 95% interval. */
export function replicate(p: SimParams, runs = 100) {
  const rs = Array.from({ length: runs }, (_, i) => simulate({ ...p, seed: p.seed + i * 7919 }));
  const summarise = (f: (r: SimResult) => number) => {
    const xs = rs.map(f).filter((x) => Number.isFinite(x));
    const m = mean(xs);
    const sd = Math.sqrt(mean(xs.map((x) => (x - m) ** 2)));
    return { mean: m, lo: quantile(xs, 0.025), hi: quantile(xs, 0.975), sd };
  };
  return {
    runs,
    utilisation: summarise((r) => r.utilisation),
    fifo: {
      urgentMeanWait: summarise((r) => r.fifo.urgentMeanWait),
      urgentP90Wait: summarise((r) => r.fifo.urgentP90Wait),
      otherMeanWait: summarise((r) => r.fifo.otherMeanWait),
      allMeanWait: summarise((r) => r.fifo.allMeanWait),
      overdueShare: summarise((r) => r.fifo.overdueShare),
      urgentOverdueShare: summarise((r) => r.fifo.urgentOverdueShare),
    },
    triage: {
      urgentMeanWait: summarise((r) => r.triage.urgentMeanWait),
      urgentP90Wait: summarise((r) => r.triage.urgentP90Wait),
      otherMeanWait: summarise((r) => r.triage.otherMeanWait),
      allMeanWait: summarise((r) => r.triage.allMeanWait),
      overdueShare: summarise((r) => r.triage.overdueShare),
      urgentOverdueShare: summarise((r) => r.triage.urgentOverdueShare),
    },
    /** Paired difference (FIFO minus triage) in urgent mean wait: same arrivals in each run. */
    urgentDaysSaved: summarise((r) => r.fifo.urgentMeanWait - r.triage.urgentMeanWait),
    example: rs[0],
  };
}
