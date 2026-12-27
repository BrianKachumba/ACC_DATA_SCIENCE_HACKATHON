import { describe, expect, it } from "vitest";
import { caseSteps } from "@/lib/staff/case-steps";
import { daysUntil } from "@/lib/config/acc";

const base = { submitted_at: "2026-12-06T09:00:00Z", due_date: "2027-01-05" };
const moved = (to: string, at: string) => ({ event_type: "status_change", payload_json: { to }, created_at: at });

describe("steps on the complaint file", () => {
  it("come only from recorded events", () => {
    const s = caseSteps({ ...base, status: "under_review" }, [moved("under_review", "2026-12-08T09:00:00Z")], [{ created_at: "2026-12-10T09:00:00Z" }], [{ submitted_at: "2026-12-21T09:00:00Z" }]);
    expect(s.map((x) => [x.label, x.at, x.done])).toEqual([
      ["Received", "6 Dec", true],
      ["Under review", "8 Dec", true],
      ["Advocate asked", "10 Dec", true],
      ["Advocate replied", "21 Dec", true],
      ["Outcome", null, false],
    ]);
  });
  it("a finished case whose advocate was never asked does not claim otherwise", () => {
    const s = caseSteps({ ...base, status: "resolved" }, [moved("resolved", "2026-12-20T09:00:00Z"), moved("under_review", "2026-12-08T09:00:00Z")], [], []);
    expect(s.map((x) => x.done)).toEqual([true, true, false, false, true]);
    expect(s[4]).toMatchObject({ label: "Resolved", at: "20 Dec" });
  });
  it("a case sent back is not finished any more", () => {
    const s = caseSteps({ ...base, status: "under_review" }, [moved("under_review", "2026-12-08T09:00:00Z"), moved("resolved", "2026-12-20T09:00:00Z"), moved("under_review", "2026-12-22T09:00:00Z")], [], []);
    expect(s[4]).toMatchObject({ label: "Outcome", done: false, at: null });
    expect(s[1].at).toBe("8 Dec");
  });
  it("counts days in Nairobi time", () => {
    expect(daysUntil("2026-12-28", new Date("2026-12-27T22:00:00Z"))).toBe(0);
    expect(daysUntil("2026-12-20", new Date("2026-12-28T09:00:00Z"))).toBe(-8);
  });
});
