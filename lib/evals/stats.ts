// Small, dependency-free statistics for the scorecard. Unit tested.

export type Interval = { low: number; high: number };

/** 95% Wilson score interval for k successes in n trials (better than k/n ± 1.96·se for small n). */
export function wilson(k: number, n: number, z = 1.96): Interval | null {
  if (n <= 0) return null;
  const p = k / n;
  const denom = 1 + (z * z) / n;
  const centre = (p + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((p * (1 - p)) / n + (z * z) / (4 * n * n))) / denom;
  return { low: Math.max(0, centre - half), high: Math.min(1, centre + half) };
}

export type Rate = { k: number; n: number; rate: number | null; ci: Interval | null };

export function rate(k: number, n: number): Rate {
  return { k, n, rate: n ? k / n : null, ci: wilson(k, n) };
}

/** "95% (76 to 99%), 19/20" */
export function formatRate(r: Rate): string {
  if (!r.n || r.rate == null || !r.ci) return "not measured";
  const p = (x: number) => `${Math.round(x * 100)}%`;
  return `${p(r.rate)} (${p(r.ci.low)} to ${p(r.ci.high)}), ${r.k}/${r.n}`;
}

/** Cohen's kappa for two raters over the same items (labels compared as strings). */
export function cohensKappa(pairs: [string, string][]): { agreement: number; kappa: number; n: number } | null {
  const n = pairs.length;
  if (!n) return null;
  const agree = pairs.filter(([a, b]) => a === b).length / n;
  const labels = [...new Set(pairs.flat())];
  const pe = labels.reduce((s, l) => s + (pairs.filter(([a]) => a === l).length / n) * (pairs.filter(([, b]) => b === l).length / n), 0);
  const kappa = pe === 1 ? 1 : (agree - pe) / (1 - pe);
  return { agreement: agree, kappa, n };
}

export function percentile(xs: number[], p: number): number | null {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

export function meanSd(xs: number[]): { mean: number; sd: number } | null {
  if (!xs.length) return null;
  const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
  const sd = xs.length > 1 ? Math.sqrt(xs.reduce((a, b) => a + (b - mean) ** 2, 0) / (xs.length - 1)) : 0;
  return { mean, sd };
}

/**
 * Pick the similarity threshold that best separates questions the knowledge base can answer
 * (should get sources) from ones it cannot (should get "no source found"), by balanced accuracy.
 */
export function calibrateThreshold(answerable: number[], unanswerable: number[]) {
  if (!answerable.length || !unanswerable.length) return null;
  const candidates = [...new Set([...answerable, ...unanswerable])].sort((a, b) => a - b);
  let best = { threshold: 0, balancedAccuracy: 0, keepAnswerable: 0, blockUnanswerable: 0 };
  for (const t of candidates) {
    const keep = answerable.filter((x) => x >= t).length / answerable.length;
    const block = unanswerable.filter((x) => x < t).length / unanswerable.length;
    const ba = (keep + block) / 2;
    if (ba > best.balancedAccuracy) best = { threshold: t, balancedAccuracy: ba, keepAnswerable: keep, blockUnanswerable: block };
  }
  return { ...best, answerableMin: Math.min(...answerable), unanswerableMax: Math.max(...unanswerable) };
}
