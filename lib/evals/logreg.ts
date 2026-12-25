// Multinomial logistic regression with L2 regularisation, for the embedding baseline of the
// triage test. No dependencies and deterministic (no random start, folds in a fixed order), so a
// re-run of the report gives the same numbers and it is unit tested.
//
// Features are sentence embeddings computed on the team's own computer (scripts/embed-triage.ts),
// so this baseline never sends complaint text to an AI provider. Each feature is standardised on
// the training cases only; the held-back cases never influence the model or its settings.

export type LogRegModel = { labels: string[]; mean: number[]; std: number[]; W: number[][]; b: number[] };
export type LogRegOptions = { lambda?: number; iterations?: number; learningRate?: number };

function softmax(z: number[]): number[] {
  const m = Math.max(...z);
  const e = z.map((x) => Math.exp(x - m));
  const s = e.reduce((a, x) => a + x, 0);
  return e.map((x) => x / s);
}

/** Full-batch gradient descent on the mean cross-entropy plus lambda/2 * |W|^2 (the bias is not penalised). */
export function trainLogReg(X: number[][], y: string[], labels: string[], opts: LogRegOptions = {}): LogRegModel {
  const lambda = opts.lambda ?? 0.01;
  const iters = opts.iterations ?? 400;
  const lr = opts.learningRate ?? 0.5;
  const n = X.length;
  const d = n ? X[0].length : 0;
  const K = labels.length;
  const mean = Array.from({ length: d }, (_, j) => X.reduce((a, x) => a + x[j], 0) / Math.max(1, n));
  const std = Array.from({ length: d }, (_, j) => Math.sqrt(X.reduce((a, x) => a + (x[j] - mean[j]) ** 2, 0) / Math.max(1, n)) || 1);
  const Z = X.map((x) => x.map((v, j) => (v - mean[j]) / std[j]));
  const yi = y.map((l) => labels.indexOf(l));
  const W = Array.from({ length: K }, () => new Array<number>(d).fill(0));
  const b = new Array<number>(K).fill(0);
  if (!n) return { labels, mean, std, W, b };
  const z = new Array<number>(K).fill(0);
  for (let it = 0; it < iters; it++) {
    const gW = Array.from({ length: K }, () => new Float64Array(d));
    const gb = new Array<number>(K).fill(0);
    for (let i = 0; i < n; i++) {
      if (yi[i] < 0) continue;
      const zi = Z[i];
      for (let k = 0; k < K; k++) {
        const w = W[k];
        let s = b[k];
        for (let j = 0; j < d; j++) s += w[j] * zi[j];
        z[k] = s;
      }
      const p = softmax(z);
      for (let k = 0; k < K; k++) {
        const g = p[k] - (k === yi[i] ? 1 : 0);
        gb[k] += g;
        const row = gW[k];
        for (let j = 0; j < d; j++) row[j] += g * zi[j];
      }
    }
    for (let k = 0; k < K; k++) {
      b[k] -= (lr * gb[k]) / n;
      const w = W[k];
      const g = gW[k];
      for (let j = 0; j < d; j++) w[j] -= lr * (g[j] / n + lambda * w[j]);
    }
  }
  return { labels, mean, std, W, b };
}

export function probaLogReg(m: LogRegModel, x: number[]): number[] {
  const z = m.W.map((w, k) => m.b[k] + w.reduce((a, wj, j) => a + wj * ((x[j] - m.mean[j]) / m.std[j]), 0));
  return softmax(z);
}

export function predictLogReg(m: LogRegModel, x: number[]): string {
  const p = probaLogReg(m, x);
  let best = 0;
  for (let k = 1; k < p.length; k++) if (p[k] > p[best]) best = k;
  return m.labels[best];
}

/**
 * Picks lambda by k-fold cross-validation on the training cases only (folds by position i % k).
 * The strongest regularisation wins a tie, since with few cases and many features overfitting
 * is the bigger risk.
 */
export function chooseLambda(X: number[][], y: string[], labels: string[], grid = [0.001, 0.01, 0.1, 1], k = 5, opts: Omit<LogRegOptions, "lambda"> = {}) {
  const scores = grid.map((lambda) => {
    let right = 0;
    for (let f = 0; f < k; f++) {
      const tr = X.map((_, i) => i).filter((i) => i % k !== f);
      const te = X.map((_, i) => i).filter((i) => i % k === f);
      const m = trainLogReg(tr.map((i) => X[i]), tr.map((i) => y[i]), labels, { ...opts, lambda });
      right += te.filter((i) => predictLogReg(m, X[i]) === y[i]).length;
    }
    return { lambda, accuracy: right / Math.max(1, X.length) };
  });
  let best = scores[0];
  for (const s of scores) if (s.accuracy >= best.accuracy) best = s;
  return { lambda: best.lambda, scores };
}
