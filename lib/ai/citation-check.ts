// The second reader: before an answer is shown, every sentence that cites a source is compared with
// that source's text by a separate AI call, and code removes the citations that do not hold. Pure
// (no server imports), so the evaluation runs exactly what the app runs.
//
// Why it exists: on 29 December 2026 the first 42 practice answers had 72 citations, and the
// independent judge found 22 that the source did not back. Most were a real section attached to an
// ordinary remark ("this is a common approach [S5]"), which makes an answer look better sourced
// than it is.
import { z } from "zod";
import { deepMapStrings, userData } from "./safety";

export const CitationCheckOutput = z.object({
  checks: z.array(z.object({ id: z.string(), backed: z.boolean(), states_law: z.boolean() })),
});
export type CitationCheck = z.infer<typeof CitationCheckOutput>["checks"][number];
export type CitedSentence = { id: string; source_id: string; sentence: string };
type Source = { id: string; section_label: string; content: string };

export const UNVERIFIED = "[general information, please verify]";
const MARKER = /\[(S\d+)\]/g;
const isQuestion = (s: string) => /\?["'”’)\s]*$/.test(s.replace(MARKER, "").trim());

/** "[S1, S4]" becomes "[S1] [S4]", so each one is checked and linked like any other marker. */
export function splitMarkers<T>(output: T): T {
  return deepMapStrings(output, (t) => t.replace(/\[(S\d+(?:\s*(?:,|;|&|and|na)\s*S\d+)+)\]/g, (_, ids: string) => [...ids.matchAll(/S\d+/g)].map((m) => `[${m[0]}]`).join(" ")));
}

function strings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(strings);
  return v && typeof v === "object" ? Object.values(v).flatMap(strings) : [];
}
/** Sentences and the white space between them, so the text can be put back as it was. */
const pieces = (t: string) => t.split(/((?<=[.!?])\s+|\n+)/);
const keyOf = (sentence: string, source: string) => `${source}|${sentence.trim()}`;

/** Every different (sentence, source) pair that needs checking. A question states nothing, so it is not sent. */
export function citedSentences(output: unknown, valid: Set<string>): CitedSentence[] {
  const seen = new Map<string, CitedSentence>();
  for (const t of strings(output))
    for (const p of pieces(t))
      for (const [, id] of p.matchAll(MARKER))
        if (valid.has(id) && !isQuestion(p) && !seen.has(keyOf(p, id))) seen.set(keyOf(p, id), { id: `c${seen.size + 1}`, source_id: id, sentence: p.trim() });
  return [...seen.values()];
}

/** What happens to one citation. Anything the check did not answer for is kept. */
export function citationFate(sentence: string, source: string, items: CitedSentence[], checks: CitationCheck[]): "keep" | "remove" | "unverified" {
  if (isQuestion(sentence)) return "remove";
  const item = items.find((x) => x.source_id === source && x.sentence === sentence.trim());
  const c = item && checks.find((x) => x.id === item.id);
  if (!c || c.backed) return "keep";
  return c.states_law ? "unverified" : "remove";
}

/**
 * Removes the citations that did not hold. A remark simply loses its marker; a statement of law
 * that its source does not back is marked for the reader to verify. The list of sources keeps only
 * those a sentence still cites.
 */
export function applyCitationCheck<T extends { citations: { source_id: string }[] }>(output: T, items: CitedSentence[], checks: CitationCheck[]): T {
  const used = new Set<string>();
  const cleaned = deepMapStrings(output, (t) =>
    pieces(t)
      .map((p) => {
        if (!p.match(MARKER)) return p;
        const fates = [...p.matchAll(MARKER)].map(([, id]) => ({ id, fate: citationFate(p, id, items, checks) }));
        const kept = fates.some((f) => f.fate === "keep");
        let marked = false;
        const text = p.replace(MARKER, (m, id: string) => {
          const fate = fates.find((f) => f.id === id)!.fate;
          if (fate === "keep") {
            used.add(id);
            return m;
          }
          // Another source still backs the sentence, or it is marked already: no second marker.
          if (fate === "remove" || kept || marked) return "";
          marked = true;
          return UNVERIFIED;
        });
        return text === p ? p : text.replace(/[ \t]{2,}/g, " ").replace(/\s+([.,;:!?])/g, "$1").trimEnd();
      })
      .join(""),
  ) as T;
  return { ...cleaned, citations: [...used].map((source_id) => ({ source_id })) };
}

export function citationCheckUser(items: CitedSentence[], sources: Source[]): string {
  const cited = sources.filter((s) => items.some((x) => x.source_id === s.id));
  return [
    `SOURCES:\n${cited.map((s) => `[${s.id}] ${s.section_label}\n${s.content.slice(0, 6000)}`).join("\n\n")}`,
    userData("sentences_to_check", items.map((x) => ({ id: x.id, source_id: x.source_id, sentence: x.sentence.replace(MARKER, "").replace(/\s+([.,;:!?])/g, "$1").trim() }))),
  ].join("\n\n");
}
