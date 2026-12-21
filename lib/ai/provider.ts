// Provider helpers shared by the app and the scripts (no server-only import here).
// HakiLens talks to any OpenAI-compatible API: OpenAI itself, or free options such as
// Google Gemini (AI_BASE_URL=https://generativelanguage.googleapis.com/v1beta/openai/).

/** The database stores 1536-dimension vectors (see migration 0001). */
export const EMBEDDING_DIMENSIONS = 1536;

/**
 * Make any embedding exactly 1536 long. Larger vectors (e.g. Gemini's 3072) come from
 * Matryoshka-trained models, where keeping the first N values and re-normalising is the
 * supported way to shorten them. Smaller vectors cannot be fixed, so we fail loudly.
 */
export function fitEmbedding(v: number[], dims = EMBEDDING_DIMENSIONS): number[] {
  if (v.length === dims) return v;
  if (v.length < dims) {
    throw new Error(`Embedding model returned ${v.length} dimensions; HakiLens needs at least ${dims}. Choose another EMBEDDING_MODEL.`);
  }
  const cut = v.slice(0, dims);
  const norm = Math.sqrt(cut.reduce((s, x) => s + x * x, 0)) || 1;
  return cut.map((x) => x / norm);
}

/** Some providers wrap JSON in ```json fences even in JSON mode; strip them. */
export function stripJsonFences(raw: string): string {
  const m = raw.trim().match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return m ? m[1] : raw;
}

/** Settings read from the environment (same names in the app and the scripts). */
export function aiSettings() {
  return {
    apiKey: process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "",
    baseURL: process.env.AI_BASE_URL || process.env.OPENAI_BASE_URL || undefined,
    timeoutMs: Number(process.env.AI_TIMEOUT_MS || 60_000),
    /** Only sent when set: e.g. "low" for Gemini 3 thinking models. Leave empty for gpt-4.1. */
    reasoningEffort: process.env.AI_REASONING_EFFORT || undefined,
    embeddingModel: process.env.EMBEDDING_MODEL || "text-embedding-3-small",
  };
}

/**
 * Time budget for one AI request, so a slow free-tier model never runs past Vercel's 60 second
 * limit. The first try on the main model gets AI_PRIMARY_TIMEOUT_MS; if it times out or the
 * provider is busy, the backup model gets what is left of AI_TOTAL_BUDGET_MS.
 */
export function aiBudget() {
  return {
    primaryTimeoutMs: Number(process.env.AI_PRIMARY_TIMEOUT_MS || 25_000),
    totalBudgetMs: Number(process.env.AI_TOTAL_BUDGET_MS || 50_000),
    /** Re-use the answer to an identical request made in the last N hours (0 = off). For rehearsed demos. */
    responseCacheHours: Number(process.env.AI_RESPONSE_CACHE_HOURS || 0),
  };
}

/** Should this error move the request to the backup model? Timeouts and busy or missing models do. */
export function isFallbackError(e: unknown): boolean {
  const err = e as { status?: number; name?: string; message?: string; constructor?: { name?: string } };
  const status = err?.status;
  if (status === 503 || status === 429 || status === 500 || status === 502 || status === 504 || status === 404) return true;
  const name = `${err?.name ?? ""} ${err?.constructor?.name ?? ""}`;
  return /Timeout|Connection|Abort/i.test(name) || /timed? ?out|ETIMEDOUT|ECONNRESET|socket hang up/i.test(String(err?.message ?? ""));
}
