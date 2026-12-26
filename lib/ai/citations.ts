// Citation checks after generation (pure, no server imports, so the evaluation runs the exact
// same code as the app): unknown [Sx] markers are replaced, citations are rebuilt from our own
// sources, and plain-text legal references that no cited source covers get a warning.
import type { Citation } from "./schemas";
import type { RetrievedSource } from "./rag";
import { citedIdsInText, deepMapStrings, scrubUnknownCitationMarkers } from "./safety";
import { coveredNumbers, markUncitedRefs } from "./legal-refs";

/**
 * After generation: keep only citations whose id exists in the retrieved set, enrich
 * them from our own data (the model never supplies titles or text), and replace any
 * inline [Sx] marker that points outside the retrieved set.
 */
export function finaliseCitations<T extends { citations: { source_id: string }[] }>(
  output: T,
  sources: RetrievedSource[],
): { output: T; citations: Citation[] } {
  const valid = new Set(sources.map((s) => s.id));
  const scrubbed = deepMapStrings(output, (s) => scrubUnknownCitationMarkers(s, valid)) as T;

  const ids = new Set<string>(scrubbed.citations.map((c) => c.source_id).filter((id) => valid.has(id)));
  // Also include sources referenced inline but forgotten in the citations list.
  for (const s of collectStrings(scrubbed)) for (const id of citedIdsInText(s)) if (valid.has(id)) ids.add(id);
  // Plain-text legal references ("section 99") that no cited source covers get a visible warning.
  const covered = coveredNumbers(sources.filter((s) => ids.has(s.id)).map((s) => s.section_label));
  const cleaned = deepMapStrings(scrubbed, (s) => markUncitedRefs(s, covered)) as T;

  const citations: Citation[] = sources
    .filter((s) => ids.has(s.id))
    .map((s) => ({
      source_id: s.id,
      document_title: s.document_title,
      section_label: s.section_label,
      source_url: s.source_url,
      excerpt: s.content,
    }));
  cleaned.citations = citations.map((c) => ({ source_id: c.source_id }));
  return { output: cleaned, citations };
}

function collectStrings(v: unknown): string[] {
  if (typeof v === "string") return [v];
  if (Array.isArray(v)) return v.flatMap(collectStrings);
  if (v && typeof v === "object") return Object.values(v).flatMap(collectStrings);
  return [];
}
