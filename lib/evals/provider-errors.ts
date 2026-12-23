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
