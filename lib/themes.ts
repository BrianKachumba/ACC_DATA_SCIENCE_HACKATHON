// Emerging issues: groups complaints by what they say, so a supervisor can see a theme growing
// (for example "land sale money held") before it shows in the fixed categories.
//
// Method: TF-IDF of each complaint's issues and chronology (the same word features as the triage
// word model, so Kiswahili and Sheng stop words are dropped), then spherical k-means (cosine) with
// a deterministic k-means++ start. k is chosen by the best mean silhouette from 2 to 8 (at least 3 complaints a theme). Each theme
// is named by its most distinctive terms (centroid weight above the average complaint). No AI and
// no data leaves the server. With fewer than 8 complaints there is nothing meaningful to group.
import { fitTfidf, tfidfVector } from "@/lib/evals/triage";
import { rng } from "@/lib/sim/queue";

export type ThemeInput = {
  id: string;
  reference_number?: string | null;
  category: string | null;
  submitted_at: string | null;
  received_at?: string | null;
  structured_json: { issues_raised?: string[] | null; chronology?: { event?: string; text?: string }[] | null; outcome_sought?: string | null } | null;
};

export type Theme = {
  terms: string[];
  size: number;
  share: number;
  /** Complaints in the last 30 days and in the 30 days before. */
  recent: number;
  previous: number;
  categories: { name: string; count: number }[];
  examples: { id: string; reference: string | null }[];
};

// Words in almost every complaint to the ACC, which would otherwise name every theme.
const DOMAIN_STOP = new Set(
  (
    "advocate advocates lawyer lawyers wakili mawakili says said told tell asked case cases matter client clients firm complaint complain acc commission sir madam mr mrs ms dr " +
    "also even still just yet one two three months weeks days years time when who what which where why how more most over all any some other others only very now then " +
    "into out up down after before since until about again ever never always new old got get gave give made make went go come came took take want wanted wrote write know knew " +
    "earlier later last next first year month week day back much many each own same such too us him her them me"
  ).split(" "),
);

/** Drop domain words, and terms in more than maxDfShare of complaints (they separate nothing). */
function pruneVocab(vec: { vocab: string[]; idf: number[] }, texts: string[], maxDfShare = 0.5) {
  const n = texts.length;
  const keep = vec.vocab.map((w, i) => {
    const parts = w.split("_");
    if (parts.some((p) => DOMAIN_STOP.has(p))) return false;
    const df = (n + 1) / Math.exp(vec.idf[i] - 1) - 1; // invert idf = ln((1+n)/(1+df)) + 1
    return df / n <= maxDfShare;
  });
  return { vocab: vec.vocab.filter((_, i) => keep[i]), idf: vec.idf.filter((_, i) => keep[i]) };
}

export function complaintText(r: ThemeInput): string {
  const p = r.structured_json ?? {};
  return [...(p.issues_raised ?? []), ...(p.chronology ?? []).map((c) => c.event ?? c.text ?? ""), p.outcome_sought ?? ""].join(" \n");
}

const dot = (a: number[], b: number[]) => a.reduce((s, x, i) => s + x * b[i], 0);
function normalise(v: number[]) {
  const n = Math.sqrt(dot(v, v)) || 1;
  return v.map((x) => x / n);
}

/** Spherical k-means: assign by cosine similarity, centroids re-normalised. Deterministic for a seed. */
export function sphericalKMeans(X: number[][], k: number, seed = 7, iterations = 50): { assign: number[]; centroids: number[][] } {
  const r = rng(seed);
  const n = X.length;
  // k-means++ start with cosine distance.
  const centroids: number[][] = [X[Math.floor(r() * n)]];
  while (centroids.length < k) {
    const d = X.map((x) => Math.max(0, 1 - Math.max(...centroids.map((c) => dot(x, c)))));
    const total = d.reduce((a, b) => a + b, 0);
    let t = r() * total;
    let pick = 0;
    for (; pick < n - 1 && t > d[pick]; pick++) t -= d[pick];
    centroids.push(X[pick]);
  }
  let assign = new Array(n).fill(0);
  for (let it = 0; it < iterations; it++) {
    const next = X.map((x) => {
      let best = 0;
      let bs = -Infinity;
      centroids.forEach((c, j) => {
        const s = dot(x, c);
        if (s > bs) [bs, best] = [s, j];
      });
      return best;
    });
    const changed = next.some((a, i) => a !== assign[i]);
    assign = next;
    for (let j = 0; j < k; j++) {
      const members = X.filter((_, i) => assign[i] === j);
      if (members.length) centroids[j] = normalise(members[0].map((_, d) => members.reduce((s, m) => s + m[d], 0)));
    }
    if (!changed && it > 0) break;
  }
  return { assign, centroids };
}

/** Mean silhouette with cosine distance (1 - similarity). Higher is better separated, in [-1, 1]. */
export function silhouette(X: number[][], assign: number[]): number {
  const k = Math.max(...assign) + 1;
  let total = 0;
  for (let i = 0; i < X.length; i++) {
    const dist = (j: number) => {
      const xs = X.map((_, t) => t).filter((t) => assign[t] === j && t !== i);
      return xs.length ? xs.reduce((s, t) => s + (1 - dot(X[i], X[t])), 0) / xs.length : null;
    };
    const a = dist(assign[i]);
    if (a === null) continue; // a singleton scores 0
    let b = Infinity;
    for (let j = 0; j < k; j++) if (j !== assign[i]) b = Math.min(b, dist(j) ?? Infinity);
    if (!Number.isFinite(b)) continue;
    total += (b - a) / Math.max(a, b);
  }
  return total / X.length;
}

/**
 * vectors: complaint embeddings by id (the ones stored for similar-complaint search). When most
 * complaints have one, themes are grouped on them (meaning, any language); otherwise on TF-IDF.
 * Theme names always come from TF-IDF terms, so they are words from the complaints themselves.
 */
export function findThemes(
  rows: ThemeInput[],
  today = new Date(),
  opts: { minK?: number; maxK?: number; vectors?: Map<string, number[]> } = {},
): { themes: Theme[]; k: number; silhouette: number | null; n: number; features: "embeddings" | "tfidf" } {
  const usable = rows.filter((r) => complaintText(r).trim().length >= 20);
  if (usable.length < 8) return { themes: [], k: 0, silhouette: null, n: usable.length, features: "tfidf" };
  const texts = usable.map(complaintText);
  const vec = pruneVocab(fitTfidf(texts, { minDf: 2, maxFeatures: 3000 }), texts);
  if (vec.vocab.length < 5) return { themes: [], k: 0, silhouette: null, n: usable.length, features: "tfidf" };
  const index = new Map(vec.vocab.map((w, i) => [w, i]));
  // A complaint with none of the kept terms has an all-zero vector; leave it out of the grouping.
  const T0 = texts.map((t) => tfidfVector(vec, t, index));
  const withEmb = opts.vectors ? usable.filter((r) => opts.vectors!.has(r.id)).length : 0;
  const features: "embeddings" | "tfidf" = withEmb >= Math.max(8, 0.8 * usable.length) ? "embeddings" : "tfidf";
  const keepRow = usable.map((r, i) => (features === "embeddings" ? opts.vectors!.has(r.id) : T0[i].some((v) => v > 0)));
  const T = T0.filter((_, i) => keepRow[i]);
  usable.splice(0, usable.length, ...usable.filter((_, i) => keepRow[i]));
  const X = features === "embeddings" ? usable.map((r) => normalise(opts.vectors!.get(r.id)!)) : T;
  if (usable.length < 8) return { themes: [], k: 0, silhouette: null, n: usable.length, features };
  const maxK = Math.min(opts.maxK ?? 8, Math.floor(usable.length / 3));
  let best: { k: number; s: number; assign: number[]; centroids: number[][] } | null = null;
  for (let k = opts.minK ?? 2; k <= maxK; k++) {
    const { assign, centroids } = sphericalKMeans(X, k);
    const s = silhouette(X, assign);
    if (!best || s > best.s + 1e-9) best = { k, s, assign, centroids };
  }
  if (!best) return { themes: [], k: 0, silhouette: null, n: usable.length, features };
  const avg = normalise(vec.vocab.map((_, d) => T.reduce((s, x) => s + x[d], 0)));
  const DAY = 86_400_000;
  const when = (r: ThemeInput) => new Date(r.received_at ?? r.submitted_at ?? 0).getTime();
  const themes: Theme[] = best.centroids
    .map((_, j) => {
      const members = usable.filter((_, i) => best!.assign[i] === j);
      // The theme's word profile: the mean TF-IDF of its complaints (whatever grouped them).
      const rowsIn = T.filter((_, i) => best!.assign[i] === j);
      const c = rowsIn.length ? normalise(vec.vocab.map((_, d) => rowsIn.reduce((s, x) => s + x[d], 0))) : avg;
      // Distinctive terms; a bigram makes its words redundant.
      const ranked = vec.vocab.map((w, d) => ({ w, s: c[d] - avg[d] })).filter((x) => x.s > 0).sort((a, b) => b.s - a.s);
      const terms: string[] = [];
      for (const { w } of ranked) {
        const label = w.replace(/_/g, " ");
        if (terms.some((t) => t.includes(label) || label.includes(t))) continue;
        terms.push(label);
        if (terms.length === 4) break;
      }
      const cats = new Map<string, number>();
      for (const m of members) cats.set(m.category ?? "Not yet categorised", (cats.get(m.category ?? "Not yet categorised") ?? 0) + 1);
      const t0 = today.getTime();
      return {
        terms,
        size: members.length,
        share: members.length / usable.length,
        recent: members.filter((m) => t0 - when(m) <= 30 * DAY).length,
        previous: members.filter((m) => t0 - when(m) > 30 * DAY && t0 - when(m) <= 60 * DAY).length,
        categories: [...cats.entries()].map(([name, count]) => ({ name, count })).sort((a, b) => b.count - a.count),
        examples: members.slice(0, 3).map((m) => ({ id: m.id, reference: m.reference_number ?? null })),
      };
    })
    .filter((t) => t.size > 0)
    .sort((a, b) => b.size - a.size);
  return { themes, k: best.k, silhouette: best.s, n: usable.length, features };
}
