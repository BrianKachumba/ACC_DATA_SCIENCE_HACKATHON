import { afterEach, describe, expect, it } from "vitest";
import { aiBudget, firstAnswer, isFallbackError } from "@/lib/ai/provider";

describe("AI time budget and fallback", () => {
  afterEach(() => {
    delete process.env.AI_HEAD_START_MS;
    delete process.env.AI_TOTAL_BUDGET_MS;
    delete process.env.AI_RESPONSE_CACHE_HOURS;
  });
  it("defaults keep a request inside Vercel's 60 second limit", () => {
    const b = aiBudget();
    expect(b.headStartMs).toBe(6_000);
    expect(b.totalBudgetMs).toBeLessThan(60_000);
    expect(b.responseCacheHours).toBe(0);
  });
  it("reads overrides", () => {
    process.env.AI_HEAD_START_MS = "3000";
    process.env.AI_RESPONSE_CACHE_HOURS = "48";
    expect(aiBudget()).toMatchObject({ headStartMs: 3_000, responseCacheHours: 48 });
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

describe("firstAnswer: the backup model is asked when the main one is slow", () => {
  const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));
  const time = { totalMs: 5_000, headStartMs: 30 };
  const models = { main: "main", backup: "backup" };

  it("a quick main model is the only one asked", async () => {
    const asked: string[] = [];
    const r = await firstAnswer(models, async (m) => (asked.push(m), "hi"), time);
    await wait(60);
    expect(r).toEqual({ value: "hi", model: "main" });
    expect(asked).toEqual(["main"]);
  });
  it("a stuck main model is overtaken and stopped", async () => {
    let stopped = false;
    const r = await firstAnswer(models, async (m, _t, signal) => {
      if (m === "backup") return "from backup";
      signal.addEventListener("abort", () => (stopped = true));
      await wait(400);
      return "late";
    }, time);
    expect(r).toEqual({ value: "from backup", model: "backup" });
    expect(stopped).toBe(true);
  });
  it("a slow main model still wins if it answers before the backup", async () => {
    const r = await firstAnswer(models, async (m) => (await wait(m === "main" ? 60 : 300), m), time);
    expect(r.model).toBe("main");
  });
  it("a busy main model moves to the backup at once", async () => {
    const t = Date.now();
    const r = await firstAnswer(models, async (m) => { if (m === "main") throw { status: 429 }; return "ok"; }, { totalMs: 5_000, headStartMs: 3_000 });
    expect(r.model).toBe("backup");
    expect(Date.now() - t).toBeLessThan(500);
  });
  it("a failed backup does not lose the main model's answer", async () => {
    const r = await firstAnswer(models, async (m) => { if (m === "backup") throw { status: 429 }; await wait(80); return "ok"; }, time);
    expect(r).toEqual({ value: "ok", model: "main" });
  });
  it("fails when both fail, and at once on a bad request", async () => {
    await expect(firstAnswer(models, async () => { throw { status: 503 }; }, time)).rejects.toMatchObject({ status: 503 });
    const asked: string[] = [];
    await expect(firstAnswer(models, async (m) => { asked.push(m); throw { status: 400 }; }, time)).rejects.toMatchObject({ status: 400 });
    expect(asked).toEqual(["main"]);
  });
});
