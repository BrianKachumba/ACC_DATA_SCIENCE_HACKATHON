// Triage category accuracy: test data types, two non-AI baselines and the metrics the /evals
// page shows. No dependencies and no API calls, so it runs offline and is unit tested.
//
// The question it answers: does the AI put a complaint in the right ACC category more often than
// a simple, cheap method would? The baselines are
//  - "majority": always the most common category in the training cases (the floor);
//  - "naive Bayes": a word-count classifier (unigrams + bigrams, Laplace smoothing) trained on
//    the dev cases. On the dev split it is scored by leave-one-out, so it never sees the case it
//    is predicting; on the holdout split it is trained on every dev case.
// The AI is never trained on these cases, so the holdout split is a fair test for all three.
import { rate, type Rate } from "./stats";
import { chooseLambda, predictLogReg, trainLogReg } from "./logreg";
import { voteLevel, type VoteLevel } from "../triage-vote";

export type TriageLang = "en" | "sw" | "sheng";
export type TriageCase = {
  id: string;
  split: "dev" | "holdout";
  lang: TriageLang;
  /** "synthetic" (written for testing) or "kenyalaw" (adapted from a published decision). */
  source: string;
  text: string;
  gold: { category: string; also_ok: string[] };
  /** For real cases: the decision or news report the facts come from, and where to read it. */
  citation?: string;
  url?: string;
};

/** One case in the report. ai is null when the AI has not been run on it yet or failed. */
export type TriageRow = {
  id: string;
  split: "dev" | "holdout";
  lang: TriageLang;
  source: string;
  gold: string;
  also_ok: string[];
  /** True when a person on the team checked the gold category (evals/labels/triage-gold.json). */
  gold_checked: boolean;
  ai: string | null;
  ai_error?: string;
  ai_model?: string;
  /** Consensus voting: every run's category in order, and the share of runs that chose ai. */
  ai_votes?: (string | null)[];
  ai_agreement?: number;
  nb: string;
  majority: string;
  /** Sentence embeddings + logistic regression; null when the case has no embedding yet. */
  emb?: string | null;
  /** TF-IDF word features + logistic regression (no download, no API); null on dev cases. */
  tfidf?: string | null;
  citation?: string;
  url?: string;
};

// ---------- text ----------
// Words that carry no category signal, in English, Kiswahili and common Sheng.
const STOP = new Set(
  (
    "the a an and or of to in on for is was are were be been it its my me i he she him her his they them their we our you your " +
    "this that these those with at by from as but not no so if then than there here have has had do does did will would can could " +
    "na ya wa za la kwa ni katika kwenye hii huu hiyo hilo yangu wangu langu zangu changu yake wake lake zake sana pia bado hata " +
    "kama lakini au ili tu sasa leo mimi yeye wao sisi hao huyu yule ile kila alafu ati sai manze"
  ).split(" "),
);

export function tokens(text: string): string[] {
  const words = text
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[0-9]+/g, " ")
    .split(/[^a-z']+/)
    .map((w) => w.replace(/'/g, ""))
    .filter((w) => w.length > 1 && !STOP.has(w));
  const bigrams = words.slice(1).map((w, i) => `${words[i]}_${w}`);
  return [...words, ...bigrams];
}

// ---------- baselines ----------
export type NbModel = { labels: string[]; logPrior: Record<string, number>; counts: Record<string, Map<string, number>>; totals: Record<string, number>; vocab: number };

export function trainNaiveBayes(examples: { text: string; label: string }[], labels: string[]): NbModel {
  const counts: NbModel["counts"] = {};
  const totals: NbModel["totals"] = {};
  const docs: Record<string, number> = {};
  const vocab = new Set<string>();
  for (const l of labels) {
    counts[l] = new Map();
    totals[l] = 0;
    docs[l] = 0;
  }
  for (const ex of examples) {
    if (!(ex.label in counts)) continue;
    docs[ex.label]++;
    for (const t of tokens(ex.text)) {
      vocab.add(t);
      counts[ex.label].set(t, (counts[ex.label].get(t) ?? 0) + 1);
      totals[ex.label]++;
    }
  }
  const n = examples.length;
  // Laplace-smoothed priors, so a category with no training case can still be predicted.
  const logPrior = Object.fromEntries(labels.map((l) => [l, Math.log((docs[l] + 1) / (n + labels.length))]));
  return { labels, logPrior, counts, totals, vocab: Math.max(1, vocab.size) };
}

export function predictNaiveBayes(m: NbModel, text: string): string {
  const ts = tokens(text);
  let best = m.labels[0];
  let bestScore = -Infinity;
  for (const l of m.labels) {
    let s = m.logPrior[l];
    for (const t of ts) s += Math.log(((m.counts[l].get(t) ?? 0) + 1) / (m.totals[l] + m.vocab));
    if (s > bestScore) {
      bestScore = s;
      best = l;
    }
  }
  return best;
}

export function majorityLabel(labels: string[], fallback: string): string {
  const c = new Map<string, number>();
  for (const l of labels) c.set(l, (c.get(l) ?? 0) + 1);
  let best = fallback;
  let n = -1;
  for (const [l, k] of c) if (k > n || (k === n && l < best)) [best, n] = [l, k];
  return best;
}

/** Sentence embeddings for the triage cases (evals/triage-embeddings.json), by case id. */
export type TriageEmbeddings = { model: string; vectors: Record<string, { h: string; v: number[] }> };

/** Short hash of a case's text, so an embedding is only used for the exact text it was made from. */
export function textHash(text: string): string {
  let h = 2166136261;
  for (let i = 0; i < text.length; i++) h = Math.imul(h ^ text.charCodeAt(i), 16777619);
  return (h >>> 0).toString(16).padStart(8, "0");
}

/**
 * Logistic regression on sentence embeddings: trained on every dev case that has an embedding,
 * with lambda chosen by 5-fold cross-validation on those dev cases, then used on the holdout.
 * Dev cases get null: /evals shows only held-back cases, and leave-one-out would mean 90 more
 * trainings for numbers nobody reads.
 */
export function embeddingPredictions(cases: TriageCase[], labels: string[], emb: TriageEmbeddings | null) {
  const out = new Map<string, string | null>();
  const vec = (c: TriageCase) => {
    const e = emb?.vectors[c.id];
    return e && e.h === textHash(c.text) ? e.v : null;
  };
  const dev = cases.filter((c) => c.split === "dev" && vec(c));
  if (!emb || dev.length < 10) {
    for (const c of cases) out.set(c.id, null);
    return { predictions: out, lambda: null as number | null, trained_on: 0 };
  }
  const X = dev.map((c) => vec(c)!);
  const y = dev.map((c) => c.gold.category);
  const { lambda } = chooseLambda(X, y, labels);
  const model = trainLogReg(X, y, labels, { lambda });
  for (const c of cases) {
    const v = vec(c);
    out.set(c.id, c.split === "holdout" && v ? predictLogReg(model, v) : null);
  }
  return { predictions: out, lambda, trained_on: dev.length };
}

// ---------- TF-IDF + logistic regression ----------
// A trained word model that needs no download and no API: the strongest "classic" baseline, and
// the model the app falls back to when the AI provider's free quota runs out (lib/triage-fallback).

export type TfidfVectorizer = { vocab: string[]; idf: number[] };

/** Vocabulary from the training texts: terms in at least minDf texts, the maxFeatures most frequent. */
export function fitTfidf(texts: string[], opts: { minDf?: number; maxFeatures?: number } = {}): TfidfVectorizer {
  const minDf = opts.minDf ?? 2;
  const maxFeatures = opts.maxFeatures ?? 1500;
  const df = new Map<string, number>();
  for (const t of texts) for (const w of new Set(tokens(t))) df.set(w, (df.get(w) ?? 0) + 1);
  const kept = [...df.entries()].filter(([, n]) => n >= minDf).sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)).slice(0, maxFeatures);
  const n = texts.length;
  return { vocab: kept.map(([w]) => w), idf: kept.map(([, k]) => Math.log((1 + n) / (1 + k)) + 1) };
}

/** Sublinear TF times IDF, L2-normalised (the usual scikit-learn settings). */
export function tfidfVector(v: TfidfVectorizer, text: string, index?: Map<string, number>): number[] {
  const idx = index ?? new Map(v.vocab.map((w, i) => [w, i]));
  const tf = new Map<number, number>();
  for (const w of tokens(text)) {
    const i = idx.get(w);
    if (i !== undefined) tf.set(i, (tf.get(i) ?? 0) + 1);
  }
  const x = new Array(v.vocab.length).fill(0);
  for (const [i, c] of tf) x[i] = (1 + Math.log(c)) * v.idf[i];
  const norm = Math.sqrt(x.reduce((a, b) => a + b * b, 0)) || 1;
  return x.map((a) => a / norm);
}

/**
 * Train the TF-IDF model on dev cases. The minimum document frequency and lambda are chosen by
 * 5-fold cross-validation on dev only (the vocabulary is rebuilt inside each fold, so the left-out
 * fold never shapes it). The held-back cases play no part in any choice.
 */
export function trainTfidfModel(dev: { text: string; label: string }[], labels: string[], grid = { minDf: [1, 2, 3], lambda: [0.001, 0.01, 0.1, 1] }, k = 5) {
  let best = { minDf: grid.minDf[0], lambda: grid.lambda[0], accuracy: -1 };
  for (const minDf of grid.minDf)
    for (const lambda of grid.lambda) {
      let right = 0;
      for (let f = 0; f < k; f++) {
        const tr = dev.filter((_, i) => i % k !== f);
        const te = dev.filter((_, i) => i % k === f);
        const v = fitTfidf(tr.map((d) => d.text), { minDf, maxFeatures: 5000 });
        const idx = new Map(v.vocab.map((w, i) => [w, i]));
        const m = trainLogReg(tr.map((d) => tfidfVector(v, d.text, idx)), tr.map((d) => d.label), labels, { lambda });
        right += te.filter((d) => predictLogReg(m, tfidfVector(v, d.text, idx)) === d.label).length;
      }
      const accuracy = right / Math.max(1, dev.length);
      // Ties go to the simpler model: higher minDf, then stronger regularisation.
      if (accuracy > best.accuracy || (accuracy === best.accuracy && (minDf > best.minDf || (minDf === best.minDf && lambda > best.lambda)))) best = { minDf, lambda, accuracy };
    }
  const vec = fitTfidf(dev.map((d) => d.text), { minDf: best.minDf, maxFeatures: 5000 });
  const index = new Map(vec.vocab.map((w, i) => [w, i]));
  const model = trainLogReg(dev.map((d) => tfidfVector(vec, d.text, index)), dev.map((d) => d.label), labels, { lambda: best.lambda });
  return { vectorizer: vec, model, lambda: best.lambda, minDf: best.minDf, cvAccuracy: best.accuracy };
}

export function tfidfPredictions(cases: TriageCase[], labels: string[]) {
  const dev = cases.filter((c) => c.split === "dev");
  const out = new Map<string, string | null>();
  if (dev.length < 10) {
    for (const c of cases) out.set(c.id, null);
    return { predictions: out, lambda: null as number | null, features: 0, trained_on: 0, minDf: null as number | null, cvAccuracy: null as number | null };
  }
  const { vectorizer, model, lambda, minDf, cvAccuracy } = trainTfidfModel(dev.map((c) => ({ text: c.text, label: c.gold.category })), labels);
  const index = new Map(vectorizer.vocab.map((w, i) => [w, i]));
  for (const c of cases) out.set(c.id, c.split === "holdout" ? predictLogReg(model, tfidfVector(vectorizer, c.text, index)) : null);
  return { predictions: out, lambda, features: vectorizer.vocab.length, trained_on: dev.length, minDf, cvAccuracy };
}

/** Baseline predictions for every case: dev by leave-one-out on dev, holdout trained on all dev. */
export function baselinePredictions(cases: TriageCase[], labels: string[]): Map<string, { nb: string; majority: string }> {
  const dev = cases.filter((c) => c.split === "dev");
  const ex = (c: TriageCase) => ({ text: c.text, label: c.gold.category });
  const out = new Map<string, { nb: string; majority: string }>();
  const full = trainNaiveBayes(dev.map(ex), labels);
  const fullMajority = majorityLabel(dev.map((c) => c.gold.category), labels[0]);
  for (const c of cases) {
    if (c.split === "dev") {
      const rest = dev.filter((d) => d.id !== c.id);
      out.set(c.id, { nb: predictNaiveBayes(trainNaiveBayes(rest.map(ex), labels), c.text), majority: majorityLabel(rest.map((d) => d.gold.category), labels[0]) });
    } else out.set(c.id, { nb: predictNaiveBayes(full, c.text), majority: fullMajority });
  }
  return out;
}

// ---------- metrics ----------
export type Method = "ai" | "nb" | "majority" | "emb" | "tfidf" | "ai_first";
const predOf = (r: TriageRow, m: Method): string | null =>
  m === "ai"
    ? r.ai
    : m === "nb"
      ? r.nb
      : m === "majority"
        ? r.majority
        : m === "emb"
          ? (r.emb ?? null)
          : m === "tfidf"
            ? (r.tfidf ?? null)
            : (r.ai_votes?.[0] ?? null);

export type ClassStats = { label: string; support: number; precision: number | null; recall: number | null; f1: number | null };
export type MethodMetrics = {
  n: number;
  accuracy: Rate;
  /** Counts a prediction as right when it is the gold category or one of also_ok. */
  lenient_accuracy: Rate;
  macro_f1: number | null;
  per_class: ClassStats[];
  by_lang: Record<TriageLang, Rate>;
  /** confusion[gold][predicted] = count */
  confusion: Record<string, Record<string, number>>;
};

export function methodMetrics(rows: TriageRow[], method: Method, labels: string[]): MethodMetrics {
  const scored = rows.filter((r) => predOf(r, method) != null);
  const right = (r: TriageRow) => predOf(r, method) === r.gold;
  const lenient = (r: TriageRow) => right(r) || r.also_ok.includes(predOf(r, method)!);
  const confusion = Object.fromEntries(labels.map((g) => [g, Object.fromEntries(labels.map((p) => [p, 0]))])) as Record<string, Record<string, number>>;
  for (const r of scored) {
    const p = predOf(r, method)!;
    if (confusion[r.gold] && p in confusion[r.gold]) confusion[r.gold][p]++;
  }
  const per_class = labels.map((l) => {
    const tp = scored.filter((r) => r.gold === l && predOf(r, method) === l).length;
    const predicted = scored.filter((r) => predOf(r, method) === l).length;
    const support = scored.filter((r) => r.gold === l).length;
    const precision = predicted ? tp / predicted : null;
    const recall = support ? tp / support : null;
    const f1 = precision != null && recall != null ? (precision + recall ? (2 * precision * recall) / (precision + recall) : 0) : null;
    return { label: l, support, precision, recall, f1 };
  });
  // Macro F1 over the categories that appear in the gold labels; a category never predicted counts as 0.
  const present = per_class.filter((c) => c.support > 0);
  const macro_f1 = present.length ? present.reduce((s, c) => s + (c.f1 ?? 0), 0) / present.length : null;
  const langs: TriageLang[] = ["en", "sw", "sheng"];
  const by_lang = Object.fromEntries(
    langs.map((g) => {
      const xs = scored.filter((r) => r.lang === g);
      return [g, rate(xs.filter(right).length, xs.length)];
    }),
  ) as Record<TriageLang, Rate>;
  return { n: scored.length, accuracy: rate(scored.filter(right).length, scored.length), lenient_accuracy: rate(scored.filter(lenient).length, scored.length), macro_f1, per_class, by_lang, confusion };
}

/** ln C(n, k) */
function logChoose(n: number, k: number) {
  let s = 0;
  for (let i = 1; i <= k; i++) s += Math.log(n - k + i) - Math.log(i);
  return s;
}

/**
 * Exact McNemar test on paired cases: b = cases only A got right, c = cases only B got right.
 * Two-sided p-value from the binomial(b + c, 0.5) distribution. p < 0.05 means the difference
 * between A and B is unlikely to be chance on this test set.
 */
export function mcnemar(pairs: [boolean, boolean][]): { b: number; c: number; p: number } {
  const b = pairs.filter(([x, y]) => x && !y).length;
  const c = pairs.filter(([x, y]) => !x && y).length;
  const n = b + c;
  if (n === 0) return { b, c, p: 1 };
  const k = Math.min(b, c);
  let tail = 0;
  for (let i = 0; i <= k; i++) tail += Math.exp(logChoose(n, i) - n * Math.LN2);
  return { b, c, p: Math.min(1, 2 * tail) };
}

/** AI against a baseline (naive Bayes by default) on the cases where both have an answer. */
export function aiVsBaseline(rows: TriageRow[], baseline: "nb" | "emb" = "nb") {
  const both = rows.filter((r) => r.ai != null && predOf(r, baseline) != null);
  return { n: both.length, ...mcnemar(both.map((r) => [r.ai === r.gold, predOf(r, baseline) === r.gold])) };
}

// ---------- consensus voting: is the agreement a calibrated confidence? ----------
export type VoteCalibration = {
  /** Cases with at least one voting run answered. */
  n: number;
  runs: number;
  /** Accuracy at each confidence level, highest first. share = fraction of cases at that level. */
  levels: { level: VoteLevel; n: number; share: number; accuracy: Rate }[];
  /** Accuracy by how many runs agreed, e.g. "3 of 3". */
  by_agree: { agree: number; answered: number; n: number; accuracy: Rate }[];
  /** The majority vote against the first run alone, on the same cases (does voting itself help?). */
  majority: Rate;
  first_run: Rate;
  /** Expected calibration error with agreement as the predicted chance of being right (0 = perfect). */
  ece: number | null;
  /** True when accuracy does not rise as agreement falls: higher levels are at least as accurate. */
  ordered: boolean | null;
};

export function voteCalibration(rows: TriageRow[]): VoteCalibration | null {
  const vs = rows.filter((r) => r.ai && r.ai_votes && r.ai_votes.filter(Boolean).length > 0);
  if (!vs.length) return null;
  const right = (r: TriageRow) => r.ai === r.gold;
  const counts = (r: TriageRow) => {
    const answered = r.ai_votes!.filter(Boolean).length;
    const agree = r.ai_votes!.filter((v) => v === r.ai).length;
    return { answered, agree };
  };
  const levels = (["high", "medium", "low"] as VoteLevel[]).map((level) => {
    const xs = vs.filter((r) => {
      const c = counts(r);
      return voteLevel(c.agree, c.answered) === level;
    });
    return { level, n: xs.length, share: xs.length / vs.length, accuracy: rate(xs.filter(right).length, xs.length) };
  });
  const keys = [...new Set(vs.map((r) => `${counts(r).agree}/${counts(r).answered}`))];
  const by_agree = keys
    .map((k) => {
      const [agree, answered] = k.split("/").map(Number);
      const xs = vs.filter((r) => `${counts(r).agree}/${counts(r).answered}` === k);
      return { agree, answered, n: xs.length, accuracy: rate(xs.filter(right).length, xs.length) };
    })
    .sort((a, b) => b.agree / b.answered - a.agree / a.answered || b.answered - a.answered);
  const ece = by_agree.reduce((a, g) => a + (g.n / vs.length) * Math.abs((g.accuracy.rate ?? 0) - g.agree / g.answered), 0);
  const present = levels.filter((l) => l.n > 0).map((l) => l.accuracy.rate ?? 0);
  const ordered = present.length < 2 ? null : present.every((x, i) => i === 0 || present[i - 1] >= x);
  const first = vs.filter((r) => r.ai_votes![0]);
  return {
    n: vs.length,
    runs: Math.max(...vs.map((r) => r.ai_votes!.length)),
    levels,
    by_agree,
    majority: rate(first.filter(right).length, first.length),
    first_run: rate(first.filter((r) => r.ai_votes![0] === r.gold).length, first.length),
    ece,
    ordered,
  };
}

/** The categories the AI confuses most often (gold → predicted), largest first. */
export function topConfusions(m: MethodMetrics, k = 3) {
  return Object.entries(m.confusion)
    .flatMap(([g, row]) => Object.entries(row).filter(([p, n]) => p !== g && n > 0).map(([p, n]) => ({ gold: g, predicted: p, n })))
    .sort((a, b) => b.n - a.n)
    .slice(0, k);
}

/** The share of each category in a real mix of complaints, from counts per category. */
export function mixShares(counts: { category: string; count: number }[]): Record<string, number> {
  const total = counts.reduce((a, c) => a + c.count, 0);
  const out: Record<string, number> = {};
  for (const c of counts) out[c.category] = (out[c.category] ?? 0) + (total ? c.count / total : 0);
  return out;
}

/**
 * Accuracy the method would get on complaints that arrive in the given mix: each category's
 * recall weighted by its share. Categories with no test cases are left out and the rest
 * re-weighted; covered says how much of the mix the test set could measure.
 */
export function mixWeightedAccuracy(m: MethodMetrics, shares: Record<string, number>): { accuracy: number | null; covered: number } {
  let covered = 0;
  let sum = 0;
  for (const c of m.per_class) {
    const w = shares[c.label] ?? 0;
    if (!w || c.recall == null) continue;
    covered += w;
    sum += w * c.recall;
  }
  return { accuracy: covered ? sum / covered : null, covered };
}

/** For the label sheet: "3", "fees or overcharging" and "Fees or overcharging" all mean the same category. */
export function readCategory(v: string, categories: string[]): string | null {
  const t = v.trim();
  if (!t) return null;
  const n = Number(t);
  if (Number.isInteger(n) && n >= 1 && n <= categories.length) return categories[n - 1];
  return categories.find((c) => c.toLowerCase() === t.toLowerCase()) ?? null;
}

/** The text sent to the AI: a complaint pack like the one triage gets in the app, without contact details and without the complainant's own category. */
export function triagePack(c: TriageCase) {
  return {
    advocate_details: { name: null, lsk_number: null, firm: null },
    issues_raised: [c.text],
    chronology: [],
    documents_list: [],
    outcome_sought: "",
    missing_information: [],
    case_type: null,
    complainant_county: null,
  };
}
