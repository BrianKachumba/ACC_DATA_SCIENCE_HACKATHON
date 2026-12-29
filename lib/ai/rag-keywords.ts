// How the app searches the law (pure, shared with the eval runner so both always use the same search).

/**
 * "vector" searches by meaning only; "hybrid" also mixes in keyword matches with equal weight.
 * Measured on the 48 practice questions on 29 December 2026: by meaning, the right section came first
 * in 39; mixed, in 22 (ranked higher in 22 questions, lower in 4). Everyday words such as "money" or
 * "advocate" match many sections and pushed the right one down. See "retrieval" on /evals.
 */
export const APP_SEARCH: "vector" | "hybrid" = "vector";

/** The keyword text for match_kb_chunks. With no keywords the function ranks by meaning alone. */
export const keywordsFor = (query: string, mode: "vector" | "hybrid" = APP_SEARCH) => (mode === "hybrid" ? keywordQuery(query) : "");

const STOP = new Set(
  "the a an and or of to in on for is are was were be been my me i you your our we it this that with what how when why who does do did can could should would will at by from as about into have has had not no yes".split(" "),
);
export function keywordQuery(text: string): string {
  const words = text
    .toLowerCase()
    .replace(/[^a-z0-9.\s]/g, " ")
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOP.has(w));
  return [...new Set(words)].slice(0, 12).join(" or ");
}

