// Deterministic evidence check for officer intake (Pipeline G). Every fact the AI extracts
// carries a short quote; code confirms the quote really appears in the text the officer pasted.
// The model cannot pass this check by asserting it: a quote that is not in the text is shown
// to the officer as "not found in the text".
//
// Matching is on words, so spacing, line breaks, punctuation and letter case may differ, but
// every word must be there in the same order. Placeholders the redaction step inserted before
// the AI call ([phone], [email], [id number]) match any short run of characters.

export type Span = { start: number; end: number };

const WORD = /[\p{L}\p{N}]+/gu;
const PLACEHOLDER = /^\[(phone|email|id number|name)\]$/i;

function escape(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

/** Find a quote in the source text. Returns its character span in the source, or null. */
export function locateQuote(quote: string | null | undefined, source: string): Span | null {
  if (!quote) return null;
  const parts = quote.split(/(\[(?:phone|email|id number|name)\])/i).filter((p) => p.trim().length > 0);
  const pieces: string[] = [];
  let words = 0;
  for (const part of parts) {
    if (PLACEHOLDER.test(part.trim())) {
      pieces.push("[\\s\\S]{1,60}?");
      continue;
    }
    const ws = part.match(WORD) ?? [];
    words += ws.length;
    if (ws.length) pieces.push(ws.map(escape).join("[^\\p{L}\\p{N}]+"));
  }
  // A quote must carry at least two real words (or one long token such as an LSK number or amount).
  if (pieces.length === 0 || (words < 2 && !(quote.match(WORD) ?? []).some((w) => w.length >= 6))) return null;
  const re = new RegExp(`(?<![\\p{L}\\p{N}])${pieces.join("[^\\p{L}\\p{N}]*")}(?![\\p{L}\\p{N}])`, "iu");
  const m = re.exec(source);
  return m ? { start: m.index, end: m.index + m[0].length } : null;
}

const norm = (s: string) => (s.toLowerCase().match(WORD) ?? []);

/** Digits of an amount, expanding "80k" / "1.6m" style shorthand. */
export function amountDigits(s: string): string {
  const m = s.toLowerCase().replace(/,/g, "").match(/(\d+(?:\.\d+)?)\s*(k|m|million|thousand)?\b/);
  if (!m) return "";
  const n = Number(m[1]) * (m[2] === "k" || m[2] === "thousand" ? 1_000 : m[2] === "m" || m[2] === "million" ? 1_000_000 : 1);
  return String(Math.round(n));
}

/**
 * Does the quote actually contain the value? Stops a real quote being paired with an invented
 * value (for example the right sentence with the wrong amount).
 */
export function quoteSupportsValue(value: string, quote: string, kind: "text" | "amount" = "text"): boolean {
  if (kind === "amount") {
    const v = amountDigits(value);
    if (!v) return false;
    const inQuote = [...quote.toLowerCase().replace(/,/g, "").matchAll(/(\d+(?:\.\d+)?)\s*(k|m|million|thousand)?\b/g)].map((m) => amountDigits(m[0]));
    return inQuote.includes(v);
  }
  const q = new Set(norm(quote));
  const vs = norm(value);
  return vs.length > 0 && vs.every((w) => q.has(w));
}

/** Phone numbers and email addresses found in the pasted text (no AI), to pre-fill contact fields. */
export function findContacts(text: string, ignoreEmails: string[] = []): { phones: string[]; emails: string[] } {
  const ignore = new Set(ignoreEmails.map((e) => e.toLowerCase()));
  const emails = [...new Set((text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi) ?? []).map((e) => e.toLowerCase()))].filter((e) => !ignore.has(e));
  const phones = [...new Set((text.match(/(?:\+?254|0)[\s-]?(?:7|1)\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g) ?? []).map((p) => p.trim()))];
  return { phones, emails };
}
