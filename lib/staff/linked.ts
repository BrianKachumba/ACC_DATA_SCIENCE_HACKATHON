// Linked complaints: which complaints on file tell a similar story, by the words they use. No AI
// and no embeddings, so it works on every complaint. "Similar" is judged against the office's own
// files: a pair counts only if it is more alike than 98% of all pairs of complaints on file.
import { fitTfidf, tfidfVector } from "@/lib/evals/triage";

export type LinkInput = { id: string; text: string; lsk: string | null };
export type Link = { a: string; b: string; similarity: number; percentile: number; sameAdvocate: boolean; shared: string[] };

const GENERIC = new Set("complainant advocate client states stated paid shillings money lawyer case matter issues category happened outcome sought asked told name email phone after before since when then still also been have has had was were with from about that this they them their not did does her his she him for the and but until because would could".split(" "));

export function similarityModel(rows: LinkInput[]) {
  const vec = fitTfidf(rows.map((r) => r.text), { minDf: 1, maxFeatures: 6000 });
  const index = new Map(vec.vocab.map((w, i) => [w, i]));
  // Sparse vectors: a complaint has far fewer words than the office's whole vocabulary.
  const X = rows.map((r) => {
    const v = tfidfVector(vec, r.text, index);
    return new Map(v.map((x, i) => [i, x] as const).filter(([, x]) => x > 0));
  });
  const sim = (i: number, j: number) => {
    const [s, l] = X[i].size < X[j].size ? [X[i], X[j]] : [X[j], X[i]];
    let d = 0;
    for (const [k, v] of s) d += v * (l.get(k) ?? 0);
    return d;
  };
  const all: number[] = [];
  for (let i = 0; i < rows.length; i++) for (let j = i + 1; j < rows.length; j++) all.push(sim(i, j));
  const sorted = [...all].sort((a, b) => a - b);
  const percentile = (s: number) => {
    let lo = 0;
    let hi = sorted.length;
    while (lo < hi) {
      const m = (lo + hi) >> 1;
      if (sorted[m] < s) lo = m + 1;
      else hi = m;
    }
    return sorted.length ? lo / sorted.length : 0;
  };
  const shared = (i: number, j: number) =>
    [...X[i]].filter(([k]) => X[j].has(k)).map(([k, v]) => ({ w: vec.vocab[k], s: v * X[j].get(k)! })).filter((x) => !x.w.includes("_") && !GENERIC.has(x.w)).sort((a, b) => b.s - a.s).slice(0, 5).map((x) => x.w);
  return { sim, percentile, shared };
}

export function findLinks(rows: LinkInput[], minPercentile = 0.98, minSimilarity = 0.15): Link[] {
  if (rows.length < 5) return [];
  const m = similarityModel(rows);
  const out: Link[] = [];
  for (let i = 0; i < rows.length; i++)
    for (let j = i + 1; j < rows.length; j++) {
      const s = m.sim(i, j);
      const p = m.percentile(s);
      const same = !!rows[i].lsk && rows[i].lsk === rows[j].lsk;
      if (s >= minSimilarity && p >= minPercentile) out.push({ a: rows[i].id, b: rows[j].id, similarity: s, percentile: p, sameAdvocate: same, shared: m.shared(i, j) });
    }
  return out.sort((x, y) => Number(y.sameAdvocate) - Number(x.sameAdvocate) || y.similarity - x.similarity);
}

/** The complaints most like one complaint: more alike than 4 in 5 pairs on file, with words to show for it. */
export function nearest(rows: LinkInput[], id: string, k = 5, minPercentile = 0.8): (Link & { other: string })[] {
  const i = rows.findIndex((r) => r.id === id);
  if (i < 0 || rows.length < 3) return [];
  const m = similarityModel(rows);
  return rows
    .map((r, j) => ({ j, s: j === i ? -1 : m.sim(i, j) }))
    .sort((a, b) => b.s - a.s)
    .slice(0, k)
    .filter((x) => x.s > 0.02)
    .map(({ j, s }) => ({ a: id, b: rows[j].id, other: rows[j].id, similarity: s, percentile: m.percentile(s), sameAdvocate: !!rows[i].lsk && rows[i].lsk === rows[j].lsk, shared: m.shared(i, j) }))
    .filter((x) => x.percentile >= minPercentile && x.shared.length > 0);
}
