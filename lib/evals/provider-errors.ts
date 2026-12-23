// How the evaluation runner reads a provider's rate-limit error. Kept apart from scripts/run-evals.ts
// so it can be unit tested.

/**
 * True for a 429 that names a per-day quota, such as Gemini's free tier
 * ("quotaId": "GenerateRequestsPerDayPerProjectPerModel-FreeTier"). Waiting minutes will not help,
 * so the run stops at once instead of retrying.
 */
export function isDailyQuota(e: unknown): boolean {
  const err = (e ?? {}) as { message?: unknown; error?: unknown };
  let body = "";
  try {
    body = JSON.stringify(err.error ?? "");
  } catch {
    body = "";
  }
  return /per ?day|daily/i.test(`${String(err.message ?? "")} ${body}`);
}

/**
 * The daily limit a provider names in its 429, when it does: Gemini says
 * "Quota exceeded for metric: ..., limit: 20, model: gemini-...", Groq says
 * "on requests per day (RPD): Limit 100". Returns null when no number is given.
 */
export function quotaDetails(e: unknown): { limit: number | null; model: string | null } {
  const err = (e ?? {}) as { message?: unknown; error?: unknown };
  let body = "";
  try {
    body = JSON.stringify(err.error ?? "");
  } catch {
    body = "";
  }
  const text = `${String(err.message ?? "")} ${body}`;
  const limit = text.match(/limit:?\s*(\d+)/i) ?? text.match(/"quotaValue"\s*:\s*"?(\d+)/);
  const model = text.match(/model:\s*([\w./-]+)/i) ?? text.match(/"model"\s*:\s*"([\w./-]+)"/);
  return { limit: limit ? Number(limit[1]) : null, model: model ? model[1].replace(/[.,]$/, "") : null };
}
