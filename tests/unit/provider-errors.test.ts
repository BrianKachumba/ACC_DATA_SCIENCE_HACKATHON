import { describe, expect, it } from "vitest";
import { isDailyQuota } from "@/lib/evals/provider-errors";

describe("isDailyQuota", () => {
  it("spots Gemini's free daily limit", () => {
    const err = {
      status: 429,
      message: "429 You exceeded your current quota",
      error: [{ error: { code: 429, status: "RESOURCE_EXHAUSTED", details: [{ violations: [{ quotaId: "GenerateRequestsPerDayPerProjectPerModel-FreeTier" }] }] } }],
    };
    expect(isDailyQuota(err)).toBe(true);
  });
  it("spots a daily limit named in the message", () => expect(isDailyQuota({ message: "Rate limit reached for requests per day (RPD)" })).toBe(true));
  it("does not treat a per-minute limit as daily", () => {
    const err = { status: 429, message: "429 quota", error: { details: [{ quotaId: "GenerateRequestsPerMinutePerProjectPerModel-FreeTier" }] } };
    expect(isDailyQuota(err)).toBe(false);
  });
  it("copes with odd errors", () => {
    expect(isDailyQuota(undefined)).toBe(false);
    expect(isDailyQuota(new Error("socket hang up"))).toBe(false);
  });
});
