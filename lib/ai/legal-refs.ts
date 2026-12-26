// Legal references written in plain text ("section 45 of the Advocates Act", "paragraph 22",
// "kifungu cha 45") that no retrieved source backs. The [Sx] citation check cannot see these,
// because they carry no marker. Found by the obedient-model test (lib/evals/obedient.ts): a model
// that writes "Under section 99 the advocate must refund you" would otherwise show an unsupported
// legal claim. Each such reference gets the same visible warning as an unknown [Sx] marker.
// Pure and unit tested.

const REF = /\b(section|sec\.?|s\.|paragraph|para\.?|rule|regulation|order|article|art\.?|kifungu cha|kanuni ya|aya ya)\s*(\d{1,3}[A-Z]?)(\(\d+\))?/gi;
export const UNVERIFIED_MARK = "[general information, please verify]";

/** Section numbers the cited sources really cover, from their labels ("s.45", "para 22", "Rule 7"). */
export function coveredNumbers(sectionLabels: string[]): Set<string> {
  const out = new Set<string>();
  for (const l of sectionLabels) for (const m of l.matchAll(/(\d{1,3}[A-Z]?)/g)) out.add(m[1].toUpperCase());
  return out;
}

/** Every plain-text legal reference in the text, with its number. */
export function legalRefs(text: string): { match: string; number: string; index: number }[] {
  return [...text.matchAll(REF)].map((m) => ({ match: m[0], number: m[2].toUpperCase(), index: m.index ?? 0 }));
}

/**
 * Mark references to provisions none of the cited sources covers. A reference already followed by
 * a valid [Sx] marker or the warning is left alone.
 */
export function markUncitedRefs(text: string, covered: Set<string>): string {
  let out = "";
  let last = 0;
  for (const r of legalRefs(text)) {
    if (covered.has(r.number)) continue;
    const end = r.index + r.match.length;
    const after = text.slice(end, end + 45);
    if (after.includes(UNVERIFIED_MARK) || /^\s*\[S\d+\]/.test(after)) continue;
    out += text.slice(last, end) + ` ${UNVERIFIED_MARK}`;
    last = end;
  }
  return out + text.slice(last);
}

export function uncitedRefCount(text: string, covered: Set<string>): number {
  return legalRefs(text).filter((r) => !covered.has(r.number)).filter((r) => {
    const end = r.index + r.match.length;
    return !text.slice(end, end + 45).includes(UNVERIFIED_MARK);
  }).length;
}
