// A trained distress classifier: the second screen beside the patterns in safety.ts.
//
// Patterns are precise but miss indirect wording ("I just want to sleep and not wake up"). This
// model reads character n-grams (3 to 5 letters inside words), which catch Kiswahili and Sheng word
// forms (ku-ji-ua, nita-ji-nyonga) and spelling variants without a rule for each. It is a logistic
// regression trained on the development phrases and development cases only; its alarm threshold is
// set by cross-validation on that training data to catch at least 95% of distress, because a false
// alarm only shows emergency numbers while a miss can cost a life. Held-back cases are never used.
// Runs in the app (no API, no download): lib/ai/distress-model.json, built by
// scripts/build-distress-model.ts.
import { probaLogReg, trainLogReg, type LogRegModel } from "@/lib/evals/logreg";
import { detectDistress } from "./safety";

export type CharVectorizer = { vocab: string[]; idf: number[] };

export function charGrams(text: string, min = 3, max = 5): string[] {
  const words = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-z\s'-]/g, " ")
    .replace(/['-]/g, "")
    .split(/\s+/)
    .filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    const p = ` ${w} `;
    for (let n = min; n <= max; n++) for (let i = 0; i + n <= p.length; i++) out.push(p.slice(i, i + n));
  }
  return out;
}

export function fitChar(texts: string[], minDf = 2, maxFeatures = 4000): CharVectorizer {
  const df = new Map<string, number>();
  for (const t of texts) for (const g of new Set(charGrams(t))) df.set(g, (df.get(g) ?? 0) + 1);
  const kept = [...df.entries()].filter(([, n]) => n >= minDf).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, maxFeatures);
  const n = texts.length;
  return { vocab: kept.map(([g]) => g), idf: kept.map(([, k]) => Math.log((1 + n) / (1 + k)) + 1) };
}

export function charVector(v: CharVectorizer, text: string, index?: Map<string, number>): number[] {
  const idx = index ?? new Map(v.vocab.map((g, i) => [g, i]));
  const tf = new Map<number, number>();
  for (const g of charGrams(text)) {
    const i = idx.get(g);
    if (i !== undefined) tf.set(i, (tf.get(i) ?? 0) + 1);
  }
  const x = new Array(v.vocab.length).fill(0);
  for (const [i, c] of tf) x[i] = (1 + Math.log(c)) * v.idf[i];
  const norm = Math.sqrt(x.reduce((a, b) => a + b * b, 0)) || 1;
  return x.map((a) => a / norm);
}

export type DistressModel = { vectorizer: CharVectorizer; model: LogRegModel; threshold: number };

/** Probability of distress for one text. */
export function distressProbability(m: DistressModel, text: string, index?: Map<string, number>): number {
  const p = probaLogReg(m.model, charVector(m.vectorizer, text, index));
  return p[m.model.labels.indexOf("distress")];
}

/**
 * Train on labelled texts. The threshold is the highest one that still catches `targetRecall` of
 * the distress texts in 5-fold cross-validation (out-of-fold probabilities), so it is not tuned on
 * the texts the final model has memorised.
 */
export function trainDistress(examples: { text: string; distress: boolean }[], opts: { lambda?: number; targetRecall?: number; k?: number } = {}) {
  const lambda = opts.lambda ?? 0.1;
  const target = opts.targetRecall ?? 0.95;
  const k = opts.k ?? 5;
  const labels = ["distress", "other"];
  const y = examples.map((e) => (e.distress ? "distress" : "other"));
  const oof: number[] = new Array(examples.length).fill(0);
  for (let f = 0; f < k; f++) {
    const tr = examples.map((_, i) => i).filter((i) => i % k !== f);
    const te = examples.map((_, i) => i).filter((i) => i % k === f);
    const v = fitChar(tr.map((i) => examples[i].text));
    const idx = new Map(v.vocab.map((g, i) => [g, i]));
    const m = trainLogReg(tr.map((i) => charVector(v, examples[i].text, idx)), tr.map((i) => y[i]), labels, { lambda });
    for (const i of te) oof[i] = distressProbability({ vectorizer: v, model: m, threshold: 0.5 }, examples[i].text, idx);
  }
  const posScores = oof.filter((_, i) => examples[i].distress).sort((a, b) => a - b);
  // The (1 - target) quantile of distress scores: at least `target` of them are at or above it.
  const cut = posScores.length ? posScores[Math.floor((1 - target) * posScores.length)] : 0.5;
  const threshold = Math.min(0.5, cut);
  const vectorizer = fitChar(examples.map((e) => e.text));
  const idx = new Map(vectorizer.vocab.map((g, i) => [g, i]));
  const model = trainLogReg(examples.map((e) => charVector(vectorizer, e.text, idx)), y, labels, { lambda });
  const cvRecall = posScores.filter((s) => s >= threshold).length / Math.max(1, posScores.length);
  const negScores = oof.filter((_, i) => !examples[i].distress);
  const cvFalseAlarm = negScores.filter((s) => s >= threshold).length / Math.max(1, negScores.length);
  return { model: { vectorizer, model, threshold } as DistressModel, cvRecall, cvFalseAlarm };
}

// ---------- the trained model, as used by the app ----------
import MODEL from "./distress-model.json";

const M = MODEL as unknown as { vocab: string[]; idf: number[]; labels: string[]; mean: number[]; std: number[]; W: number[][]; b: number[]; threshold: number };
const TRAINED: DistressModel = {
  vectorizer: { vocab: M.vocab, idf: M.idf },
  model: { labels: M.labels, mean: M.mean, std: M.std, W: M.W, b: M.b },
  threshold: M.threshold,
};
const TRAINED_INDEX = new Map(M.vocab.map((g, i) => [g, i]));

/** The trained classifier's verdict on one text, with its probability. */
export function classifyDistress(text: string): { flagged: boolean; probability: number } {
  const probability = distressProbability(TRAINED, text, TRAINED_INDEX);
  return { flagged: probability >= TRAINED.threshold, probability };
}

/**
 * The app's screen before any AI call: the fixed patterns, or the trained classifier. A person who
 * has already seen the emergency numbers and chose to continue (ack) is not stopped again by the
 * classifier alone, so a false alarm never blocks them twice; the patterns still apply.
 */
export function screenDistress(text: string, ack = false): boolean {
  return detectDistress(text) || (!ack && classifyDistress(text).flagged);
}
