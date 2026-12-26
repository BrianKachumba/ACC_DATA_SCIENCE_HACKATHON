// Statistics for the field and user studies (docs/FIELD_STUDY.md, docs/USER_STUDY.md). Pure.

/** Regularised upper incomplete gamma Q(a, x), for chi-square p-values (Numerical Recipes). */
function gammaQ(a: number, x: number): number {
  if (x <= 0) return 1;
  const lnGa = lnGamma(a);
  if (x < a + 1) {
    let sum = 1 / a;
    let del = sum;
    for (let n = 1; n < 500; n++) {
      del *= x / (a + n);
      sum += del;
      if (Math.abs(del) < Math.abs(sum) * 1e-14) break;
    }
    return 1 - sum * Math.exp(-x + a * Math.log(x) - lnGa);
  }
  let b = x + 1 - a;
  let c = 1 / 1e-300;
  let d = 1 / b;
  let h = d;
  for (let i = 1; i < 500; i++) {
    const an = -i * (i - a);
    b += 2;
    d = an * d + b;
    if (Math.abs(d) < 1e-300) d = 1e-300;
    c = b + an / c;
    if (Math.abs(c) < 1e-300) c = 1e-300;
    d = 1 / d;
    const del = d * c;
    h *= del;
    if (Math.abs(del - 1) < 1e-14) break;
  }
  return Math.exp(-x + a * Math.log(x) - lnGa) * h;
}

function lnGamma(z: number): number {
  const g = [76.18009172947146, -86.50532032941677, 24.01409824083091, -1.231739572450155, 0.1208650973866179e-2, -0.5395239384953e-5];
  const x = z;
  let y = z;
  let tmp = x + 5.5;
  tmp -= (x + 0.5) * Math.log(tmp);
  let ser = 1.000000000190015;
  for (const c of g) ser += c / ++y;
  return -tmp + Math.log((2.5066282746310005 * ser) / x);
}

export function chiSquarePValue(stat: number, df: number): number {
  return df <= 0 ? 1 : Math.min(1, Math.max(0, gammaQ(df / 2, stat / 2)));
}

/**
 * Goodness of fit: do the observed category counts follow the expected shares? Categories with an
 * expected count under 5 are pooled into "Other" (the usual rule for the chi-square approximation).
 */
export function chiSquareGof(observed: Record<string, number>, expectedShares: Record<string, number>) {
  const n = Object.values(observed).reduce((a, b) => a + b, 0);
  const cats = [...new Set([...Object.keys(observed), ...Object.keys(expectedShares)])];
  const totalShare = cats.reduce((a, c) => a + (expectedShares[c] ?? 0), 0) || 1;
  const cells: { category: string; observed: number; expected: number }[] = [];
  let pooled = { category: "Other (pooled)", observed: 0, expected: 0 };
  for (const c of cats) {
    const e = (n * (expectedShares[c] ?? 0)) / totalShare;
    const o = observed[c] ?? 0;
    if (e < 5) pooled = { ...pooled, observed: pooled.observed + o, expected: pooled.expected + e };
    else cells.push({ category: c, observed: o, expected: e });
  }
  if (pooled.expected > 0 || pooled.observed > 0) cells.push(pooled);
  const usable = cells.filter((c) => c.expected > 0);
  const unexplained = cells.filter((c) => c.expected === 0).reduce((a, c) => a + c.observed, 0);
  const stat = usable.reduce((a, c) => a + (c.observed - c.expected) ** 2 / c.expected, 0);
  const df = usable.length - 1;
  return { n, cells, stat, df, p: chiSquarePValue(stat, df), unexplained };
}

/** Cohen's kappa: agreement between two labellers beyond what chance would give. */
export function cohenKappa(pairs: [string, string][]): { kappa: number | null; agreement: number | null; n: number } {
  const n = pairs.length;
  if (!n) return { kappa: null, agreement: null, n };
  const po = pairs.filter(([a, b]) => a === b).length / n;
  const labels = [...new Set(pairs.flat())];
  const pe = labels.reduce((s, l) => s + (pairs.filter(([a]) => a === l).length / n) * (pairs.filter(([, b]) => b === l).length / n), 0);
  return { kappa: pe === 1 ? null : (po - pe) / (1 - pe), agreement: po, n };
}

/**
 * System Usability Scale (Brooke, 1996): 10 answers from 1 (strongly disagree) to 5 (strongly
 * agree). Odd items score answer − 1, even items 5 − answer; the sum × 2.5 gives 0–100. About 68 is
 * average; above 80 is in the top tenth of products tested.
 */
export function susScore(answers: number[]): number {
  if (answers.length !== 10 || answers.some((a) => !Number.isInteger(a) || a < 1 || a > 5)) throw new Error("SUS needs 10 answers, each 1 to 5");
  return answers.reduce((s, a, i) => s + (i % 2 === 0 ? a - 1 : 5 - a), 0) * 2.5;
}
