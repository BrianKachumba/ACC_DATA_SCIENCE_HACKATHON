// Advocate identity helpers. The LSK admission number drives same-advocate matching and the
// per-advocate counts, so it must come from the person's own words, never from the AI alone.

/**
 * LSK admission numbers look like "P.105/1234/15". The demo data uses clearly fake numbers
 * like "DEMO/2019/0457", which are accepted too. Returns a normalised form, or null.
 */
export function normaliseLsk(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const s = raw.toUpperCase().replace(/\s+/g, "").replace(/^P(?=105)/, "P.");
  return /^P\.105\/\d{1,6}\/\d{2,4}$/.test(s) || /^DEMO\/\d{4}\/\d{3,5}$/.test(s) ? s : null;
}

/**
 * Pick the advocate's LSK number for a complaint pack: the case record wins; a number the AI
 * extracted is used only if it is well formed AND appears in text the person wrote.
 */
export function pickAdvocateLsk(caseValue: string | null | undefined, aiValue: string | null | undefined, personText: string): string | null {
  if (caseValue && caseValue.trim()) return caseValue.trim();
  const n = normaliseLsk(aiValue);
  if (!n) return null;
  const haystack = personText.toUpperCase().replace(/\s+/g, "");
  return haystack.includes(n.replace(/^P\./, "")) ? n : null;
}

/** Same idea for the advocate's name: the case record wins over the AI. */
export function pickAdvocateName(caseValue: string | null | undefined, aiValue: string | null | undefined): string | null {
  return caseValue?.trim() || aiValue?.trim() || null;
}
