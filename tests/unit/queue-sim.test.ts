import { describe, expect, it } from "vitest";
import { DEFAULT_PARAMS, makeArrivals, replicate, rng, runPolicy, simulate } from "@/lib/sim/queue";

describe("queue simulation", () => {
  it("is reproducible for a seed", () => {
    const a = rng(42);
    const b = rng(42);
    expect([a(), a(), a()]).toEqual([b(), b(), b()]);
    expect(simulate(DEFAULT_PARAMS).fifo.urgentMeanWait).toBe(simulate(DEFAULT_PARAMS).fifo.urgentMeanWait);
  });

  it("arrives at about the published rate", () => {
    const p = { ...DEFAULT_PARAMS, days: 2000 };
    const n = makeArrivals(p).length;
    expect(n / p.days).toBeGreaterThan(p.arrivalsPerDay * 0.93);
    expect(n / p.days).toBeLessThan(p.arrivalsPerDay * 1.07);
  });

  it("with perfect triage, urgent complaints never wait longer than under oldest-first", () => {
    const p = { ...DEFAULT_PARAMS, sensitivity: 1, specificity: 1, officers: 2, reviewHoursPerOfficerPerDay: 1.5 };
    const jobs = makeArrivals(p);
    expect(runPolicy(jobs, p, "triage").urgentMeanWait).toBeLessThanOrEqual(runPolicy(jobs, p, "fifo").urgentMeanWait);
  });

  it("does not shorten the queue: the same work gets done either way", () => {
    const p = { ...DEFAULT_PARAMS, officers: 3 };
    const r = simulate(p);
    expect(Math.abs(r.fifo.allMeanWait - r.triage.allMeanWait)).toBeLessThan(0.5);
  });

  it("helps urgent complaints most when officers are overloaded", () => {
    const busy = replicate({ ...DEFAULT_PARAMS, reviewHoursPerOfficerPerDay: 1.5 }, 30);
    const idle = replicate({ ...DEFAULT_PARAMS, officers: 4, reviewHoursPerOfficerPerDay: 3 }, 30);
    expect(busy.utilisation.mean).toBeGreaterThan(1);
    expect(busy.urgentDaysSaved.mean).toBeGreaterThan(idle.urgentDaysSaved.mean);
    expect(busy.urgentDaysSaved.lo).toBeGreaterThan(0);
  });
});
