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
 * limit. The main model gets a head start of AI_HEAD_START_MS; if it has not answered by then the
 * backup model is asked too and the first answer is used (see firstAnswer).
 */
export function aiBudget() {
  return {
    headStartMs: Number(process.env.AI_HEAD_START_MS || 6_000),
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

/**
 * Ask the main model; if it has not answered after its head start, ask the backup as well and take
 * whichever answers first. Free-tier models are either quick or stuck for half a minute, so waiting
 * for a timeout before trying the backup made people wait for nothing. If the main model is busy or
 * missing, the backup is asked at once. A bad request is not hidden: it fails as before.
 */
export async function firstAnswer<T>(
  models: { main: string; backup?: string },
  ask: (model: string, timeoutMs: number, signal: AbortSignal) => Promise<T>,
  time: { totalMs: number; headStartMs: number },
): Promise<{ value: T; model: string }> {
  const { main } = models;
  const backup = models.backup && models.backup !== main ? models.backup : null;
  const started = Date.now();
  const stop = new AbortController();
  const run = (model: string) => ask(model, Math.max(1_000, time.totalMs - (Date.now() - started)), stop.signal).then((value) => ({ value, model }));
  if (!backup) return run(main);
  return new Promise((resolve, reject) => {
    let settled = false;
    let asked = false;
    let mainError: unknown = null;
    let backupFailed = false;
    const end = (fn: () => void) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      fn();
      stop.abort(); // the slower one is no longer needed
    };
    const askBackup = () => {
      if (asked || settled) return;
      asked = true;
      run(backup).then(
        (r) => end(() => resolve(r)),
        (e) => {
          backupFailed = true;
          // Keep waiting for the main model unless it has failed too.
          if (mainError) end(() => reject(e));
        },
      );
    };
    const timer = setTimeout(askBackup, time.headStartMs);
    run(main).then(
      (r) => end(() => resolve(r)),
      (e) => {
        mainError = e;
        if (!isFallbackError(e) || backupFailed) return end(() => reject(e));
        askBackup();
      },
    );
  });
}
