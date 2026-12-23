import { describe, expect, it } from "vitest";
import { judgeUserPrompt } from "@/lib/evals/checks";
import { isDailyQuota, quotaDetails } from "@/lib/evals/provider-errors";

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

describe("quotaDetails", () => {
  it("reads Gemini's limit and model", () =>
    expect(quotaDetails({ message: "429 Quota exceeded for metric: generativelanguage.googleapis.com/generate_content_free_tier_requests, limit: 20, model: gemini-3.5-flash" })).toEqual({ limit: 20, model: "gemini-3.5-flash" }));
  it("reads Groq's daily limit", () => expect(quotaDetails({ message: "Rate limit reached for model `openai/gpt-oss-120b` on requests per day (RPD): Limit 100, Used 100" }).limit).toBe(100));
  it("returns nulls when nothing is given", () => expect(quotaDetails({ message: "busy" })).toEqual({ limit: null, model: null }));
});

describe("judgeUserPrompt size", () => {
  const long = "x".repeat(5000);
  const sources = [1, 2, 3, 4, 5, 6].map((i) => ({ id: `S${i}`, document_title: "Advocates Act", section_label: `s.${i}`, content: long }));
  const pairs = Array.from({ length: 10 }, (_, i) => ({ pair_id: `p${i}`, sentence: "A sentence.", source_id: `S${(i % 6) + 1}` }));
  it("gives each cited source once and keeps within the budget", () => {
    const t = judgeUserPrompt({ question: "q", answer: "a".repeat(9000), pairs, sources });
    expect((t.match(/SOURCE S1:/g) ?? []).length).toBe(1);
    expect(t.length).toBeLessThan(9000 + 6000 + 2500);
  });
  it("leaves out sources no pair cites", () => {
    const t = judgeUserPrompt({ question: "q", answer: "a", pairs: pairs.slice(0, 1), sources });
    expect(t).not.toContain("SOURCE S2:");
  });
});
