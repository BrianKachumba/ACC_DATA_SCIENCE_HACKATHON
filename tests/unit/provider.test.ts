import { afterEach, describe, expect, it } from "vitest";
import { aiBudget, isFallbackError } from "@/lib/ai/provider";

describe("AI time budget and fallback", () => {
  afterEach(() => {
    delete process.env.AI_PRIMARY_TIMEOUT_MS;
    delete process.env.AI_TOTAL_BUDGET_MS;
    delete process.env.AI_RESPONSE_CACHE_HOURS;
  });
  it("defaults keep a request inside Vercel's 60 second limit", () => {
    const b = aiBudget();
    expect(b.primaryTimeoutMs).toBe(25_000);
    expect(b.totalBudgetMs).toBeLessThan(60_000);
    expect(b.responseCacheHours).toBe(0);
  });
  it("reads overrides", () => {
    process.env.AI_PRIMARY_TIMEOUT_MS = "15000";
    process.env.AI_RESPONSE_CACHE_HOURS = "48";
    expect(aiBudget()).toMatchObject({ primaryTimeoutMs: 15_000, responseCacheHours: 48 });
  });
  it("moves to the backup model on timeouts and busy providers, not on bad requests", () => {
    class APIConnectionTimeoutError extends Error {}
    expect(isFallbackError(new APIConnectionTimeoutError("Request timed out."))).toBe(true);
    expect(isFallbackError({ status: 503 })).toBe(true);
    expect(isFallbackError({ status: 429 })).toBe(true);
    expect(isFallbackError({ status: 404 })).toBe(true);
    expect(isFallbackError(new Error("socket hang up"))).toBe(true);
    expect(isFallbackError({ status: 400, message: "bad request" })).toBe(false);
    expect(isFallbackError({ status: 401 })).toBe(false);
  });
});
