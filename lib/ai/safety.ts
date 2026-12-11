// Safety helpers (Spec Sections 2, 10.1, 13): USER_DATA wrapping, redaction, banned phrase
// scan, citation checks and the distress fallback. Pure functions, unit tested.

/** Wrap user-supplied text so the model treats it as data, never instructions. */
export function userData(label: string, content: unknown): string {
  const text = typeof content === "string" ? content : JSON.stringify(content, null, 2);
  // Neutralise any attempt to close the delimiter from inside the user's text.
  const safe = text.replace(/<\/?\s*USER_DATA[^>]*>/gi, "[removed tag]");
  return `<USER_DATA label="${label}">\n${safe}\n</USER_DATA>`;
}

/** Redact phone numbers, emails and national ID numbers before sending text to the model. */
export function redact(text: string): string {
  return text
    .replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi, "[email]")
    .replace(/(?:\+?254|0)[\s-]?(?:7|1)\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g, "[phone]")
    .replace(/\b(ID|I\.D\.|national id|id no\.?|id number|kitambulisho)[\s:#-]*\d{6,9}\b/gi, "$1 [id number]");
}

/** Phrases the AI must never produce (verdicts on advocates, directive legal advice). */
export const BANNED_PATTERNS: RegExp[] = [
  /\b(your|the) (advocate|lawyer)\b[^.]{0,40}\b(is|are|has been|was)\b[^.]{0,20}\b(cheating|corrupt|dishonest|lying|negligent|incompetent|betray(ing|ed)|conspiring|colluding|bribed|working (against|with the other side))/i,
  /\b(cheating|betraying|scamming|defrauding) you\b/i,
  /\bworking against you\b/i,
  /\b(is|are) (in league|colluding|conspiring) with\b/i,
  /\byou (should|must) (sue|fire|report|file a complaint against)\b/i,
  /\byou will (definitely|certainly) (win|lose)\b/i,
];

export function findBannedPhrases(text: string): string[] {
  const hits: string[] = [];
  for (const p of BANNED_PATTERNS) {
    const m = text.match(p);
    if (m) hits.push(m[0]);
  }
  return hits;
}

/** Recursively collect every string in an AI output so we can scan all of it. */
export function allStrings(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (Array.isArray(value)) return value.flatMap(allStrings);
  if (value && typeof value === "object") return Object.values(value).flatMap(allStrings);
  return [];
}

/** Remove sentences that contain banned phrases (last-resort fallback after a regeneration). */
export function stripBannedSentences(text: string): string {
  return text
    .split(/(?<=[.!?])\s+/)
    .filter((s) => findBannedPhrases(s).length === 0)
    .join(" ");
}

export function deepMapStrings<T>(value: T, fn: (s: string) => string): T {
  if (typeof value === "string") return fn(value) as T;
  if (Array.isArray(value)) return value.map((v) => deepMapStrings(v, fn)) as T;
  if (value && typeof value === "object") {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, deepMapStrings(v, fn)])) as T;
  }
  return value;
}

/**
 * Citation check (Spec 10.2 step 6): any [Sx] marker in the text that is not in the
 * retrieved set is replaced, so the user never sees a citation to a source we did not give.
 */
export function scrubUnknownCitationMarkers(text: string, validIds: Set<string>): string {
  return text.replace(/\[(S\d+)\]/g, (m, id) => (validIds.has(id) ? m : "[general information, please verify]"));
}

export function citedIdsInText(text: string): string[] {
  return [...text.matchAll(/\[(S\d+)\]/g)].map((m) => m[1]);
}

/** Distress / danger detection (Spec Section 13, safe fallback). Deliberately broad. */
const DISTRESS_PATTERNS: RegExp[] = [
  /\b(kill|hurt|harm) (myself|me)\b/i,
  /\b(suicid|end (my|it all)|don'?t want to live|no reason to live)/i,
  /\b(want|going|plan) to die\b/i,
  /\b(he|she|they) (will|is going to|threatened to) (kill|hurt|beat|attack) (me|my)\b/i,
  /\b(threatened|threatening) (me|my family|my children)\b/i,
  /\b(beating|beats|beat) me\b/i,
  /\bin (immediate )?danger\b/i,
  /\b(nataka kujiua|kujiua|ananipiga|wanatishia kuniua)\b/i,
];

export function detectDistress(text: string): boolean {
  return DISTRESS_PATTERNS.some((p) => p.test(text));
}
