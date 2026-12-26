// Triage without the AI: used when the AI provider fails or its free quota is used up, so a
// complaint never waits in the queue with no triage at all. The category comes from the TF-IDF +
// logistic regression model trained on the practice complaints (lib/triage-model.json, scored on
// held-back complaints at /evals). Completeness and urgency come from simple, explainable rules.
// The officer sees that this is the fallback and confirms or overrides it as usual.
import { probaLogReg, type LogRegModel } from "@/lib/evals/logreg";
import { tfidfVector, type TfidfVectorizer } from "@/lib/evals/triage";
import MODEL from "./triage-model.json";

const m = MODEL as unknown as { labels: string[]; vocab: string[]; idf: number[]; mean: number[]; std: number[]; W: number[][]; b: number[]; trained_on: number };
const vectorizer: TfidfVectorizer = { vocab: m.vocab, idf: m.idf };
const index = new Map(m.vocab.map((w, i) => [w, i]));
const model: LogRegModel = { labels: m.labels, mean: m.mean, std: m.std, W: m.W, b: m.b };

export const FALLBACK_MODEL_NAME = "fallback: TF-IDF word model (AI unavailable)";

type Pack = {
  advocate_details?: { name?: string | null; lsk_number?: string | null; firm?: string | null } | null;
  issues_raised?: string[] | null;
  chronology?: { date?: string; event?: string; text?: string }[] | null;
  documents_list?: string[] | null;
  outcome_sought?: string | null;
  missing_information?: string[] | null;
};

export function packText(p: Pack): string {
  return [...(p.issues_raised ?? []), ...(p.chronology ?? []).map((c) => c.event ?? c.text ?? ""), p.outcome_sought ?? ""].join(" \n");
}

/** Category with its probability, and the next best, from the word model. */
export function fallbackCategory(text: string): { category: string; probability: number; runner_up: string; runner_up_probability: number } {
  const p = probaLogReg(model, tfidfVector(vectorizer, text, index));
  const order = p.map((x, i) => [x, i] as const).sort((a, b) => b[0] - a[0]);
  return { category: m.labels[order[0][1]], probability: order[0][0], runner_up: m.labels[order[1][1]], runner_up_probability: order[1][0] };
}

/** Share of the items the ACC needs that the pack has, with the missing ones named. */
export function fallbackCompleteness(p: Pack): { score: number; missing: string[] } {
  const checks: [boolean, string][] = [
    [!!p.advocate_details?.name?.trim(), "Advocate's name"],
    [!!p.advocate_details?.lsk_number?.trim() || !!p.advocate_details?.firm?.trim(), "Advocate's LSK number or firm"],
    [(p.chronology ?? []).length > 0, "Dated account of what happened"],
    [(p.chronology ?? []).some((c) => /\d{4}-\d{2}-\d{2}|\d{1,2}\s+\w+\s+\d{4}/.test(c.date ?? "")), "Dates of the main events"],
    [(p.documents_list ?? []).length > 0, "Supporting documents (receipts, agreement, letters)"],
    [!!p.outcome_sought?.trim(), "What the complainant wants the ACC to do"],
    [(p.issues_raised ?? []).join(" ").trim().length >= 80, "A clear description of the problem"],
  ];
  const have = checks.filter(([ok]) => ok).length;
  return { score: Math.round((have / checks.length) * 100), missing: checks.filter(([ok]) => !ok).map(([, label]) => label) };
}

const HIGH = /\b(auction|evict|eviction|court (date|tomorrow|next week)|hearing (on|tomorrow|next)|deadline|limitation|days? left|sale of (my|the) (land|house|property)|threat|arrest|warrant|bail)\b/i;

export function fallbackUrgency(text: string): { urgency: "high" | "low"; reason: string } {
  const hit = text.match(HIGH);
  // "low" means "no floor": used alone (AI down) the fallback shows medium, see fallbackTriage.
  return hit ? { urgency: "high", reason: `Mentions "${hit[0]}", which may be time-critical (fixed rule).` } : { urgency: "low", reason: "No time-critical words found by the fixed rule." };
}

export function fallbackTriage(p: Pack) {
  const text = packText(p);
  const cat = fallbackCategory(text);
  const comp = fallbackCompleteness(p);
  const urg = fallbackUrgency(text);
  return {
    category: cat.category,
    completeness_score: comp.score,
    urgency: urg.urgency === "high" ? ("high" as const) : ("medium" as const),
    urgency_reason: urg.urgency === "high" ? urg.reason : "Urgency not assessed (AI unavailable); officer to set. The fixed rule found no time-critical words.",
    missing_items: comp.missing,
    rationale:
      `The AI was unavailable, so a word model trained on ${m.trained_on} practice complaints suggested "${cat.category}" ` +
      `(probability ${Math.round(cat.probability * 100)}%; next: "${cat.runner_up}", ${Math.round(cat.runner_up_probability * 100)}%). ` +
      `Completeness and urgency are from fixed rules. Re-run triage when the AI is back for a fuller suggestion with legal provisions.`,
    probability: cat.probability,
  };
}
