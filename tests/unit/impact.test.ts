import { describe, expect, it } from "vitest";
import { DEFAULT_IMPACT, estimateImpact } from "@/lib/impact";

describe("impact estimate", () => {
  it("adds triage time and avoided requests", () => {
    const r = estimateImpact({ ...DEFAULT_IMPACT, complaintsPerQuarter: 150, minutesWithout: 30, minutesWith: 10, incompleteShare: 0.4, incompleteReduction: 0.5, minutesPerRequest: 15, daysPerRequest: 10 });
    expect(r.complaintsPerYear).toBe(600);
    expect(r.hoursSavedTriage).toBe(200);
    expect(r.requestsAvoided).toBe(120);
    expect(r.hoursSavedRequests).toBe(30);
    expect(r.waitingDaysAvoided).toBe(1200);
  });
  it("never counts negative savings", () => {
    expect(estimateImpact({ ...DEFAULT_IMPACT, minutesWith: 99, incompleteReduction: 0 }).hoursSaved).toBe(0);
  });
});
