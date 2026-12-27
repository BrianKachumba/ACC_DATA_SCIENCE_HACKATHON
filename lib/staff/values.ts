// Finds the checkable values in a piece of text: amounts, dates, people and contact details, in
// English and Kiswahili. Pure rules, no AI. Every officer tool uses these, so a value means the
// same thing in the case brief, the letter checker and the evidence desk.

export type Found<T> = { value: T; raw: string; index: number };

// ---------- amounts ----------
const MULT: Record<string, number> = { k: 1e3, thousand: 1e3, elfu: 1e3, m: 1e6, million: 1e6, milioni: 1e6 };
const NUM = "\\d{1,3}(?:,\\d{3})+(?:\\.\\d+)?|\\d+(?:\\.\\d+)?";
const AMOUNT = [
  // KSh 80,000 · KES 1.2 million · Kshs. 5,000/= · shilingi 80,000
  new RegExp(`\\b(?:k\\s?shs?|kes|shs?|shilingi)\\b\\.?\\s*(${NUM})\\s*(k|thousand|m|million)?\\b`, "gi"),
  // 80,000 shillings · 1.2 million shillings · 5,000/=
  new RegExp(`(?<![\\d,.])(${NUM})\\s*(k|thousand|m|million)?\\s*(?:shillings?|shilingi|bob\\b|/=|/-)`, "gi"),
  // a bare grouped number (80,000): in these letters that is always money
  /(?<![\d,./-])(\d{1,3}(?:,\d{3})+)(?![\d,])/g,
];

export function amounts(text: string): Found<number>[] {
  const out: Found<number>[] = [];
  for (const re of AMOUNT)
    for (const m of text.matchAll(re)) {
      const v = Number(m[1].replace(/,/g, "")) * (MULT[(m[2] ?? "").toLowerCase()] ?? 1);
      if (!(v > 0)) continue;
      const at = m.index!;
      if (out.some((o) => at < o.index + o.raw.length && o.index < at + m[0].length)) continue;
      out.push({ value: Math.round(v * 100) / 100, raw: m[0].trim(), index: at });
    }
  return out.sort((a, b) => a.index - b.index);
}

export const ksh = (n: number) => `KSh ${n.toLocaleString("en-KE", { maximumFractionDigits: 2 })}`;

// ---------- dates ----------
const MONTHS: Record<string, number> = {};
[
  ["january", "jan", "januari"], ["february", "feb", "februari"], ["march", "mar", "machi"], ["april", "apr", "aprili"], ["may", "mei"], ["june", "jun", "juni"],
  ["july", "jul", "julai"], ["august", "aug", "agosti"], ["september", "sept", "sep", "septemba"], ["october", "oct", "oktoba"], ["november", "nov", "novemba"], ["december", "dec", "desemba"],
].forEach((names, i) => names.forEach((n) => (MONTHS[n] = i + 1)));
const MON = Object.keys(MONTHS).sort((a, b) => b.length - a.length).join("|");
const p2 = (n: number) => String(n).padStart(2, "0");
const okDay = (y: number, m: number, d: number) => m >= 1 && m <= 12 && d >= 1 && d <= new Date(Date.UTC(y, m, 0)).getUTCDate();

/** value is YYYY-MM-DD, YYYY-MM (month only) or --MM-DD (no year given). */
export function dates(text: string): Found<string>[] {
  const out: Found<string>[] = [];
  const add = (value: string | null, m: RegExpMatchArray) => {
    if (!value) return;
    const at = m.index!;
    if (out.some((o) => at < o.index + o.raw.length && o.index < at + m[0].length)) return;
    out.push({ value, raw: m[0], index: at });
  };
  // An impossible date (31 February) is kept as written, so it can never match the file.
  const full = (y: number, m: number, d: number) => (m >= 1 && m <= 12 && d >= 1 && d <= 31 ? `${y}-${p2(m)}-${p2(d)}` : null);
  for (const m of text.matchAll(/\b(20\d{2}|19\d{2})-(\d{2})-(\d{2})\b/g)) add(full(+m[1], +m[2], +m[3]), m);
  // Kenyan order: day/month/year
  for (const m of text.matchAll(/\b(\d{1,2})[/.](\d{1,2})[/.](20\d{2}|\d{2})\b/g)) add(full(m[3].length === 2 ? 2000 + +m[3] : +m[3], +m[2], +m[1]), m);
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(?:of|ya))?\\s+(${MON})\\.?,?\\s+(\\d{4})\\b`, "gi"))) add(full(+m[3], MONTHS[m[2].toLowerCase()], +m[1]), m);
  for (const m of text.matchAll(new RegExp(`\\b(${MON})\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(\\d{4})\\b`, "gi"))) add(full(+m[3], MONTHS[m[1].toLowerCase()], +m[2]), m);
  for (const m of text.matchAll(new RegExp(`\\b(${MON})\\.?,?\\s+(20\\d{2})\\b`, "gi"))) add(`${m[2]}-${p2(MONTHS[m[1].toLowerCase()])}`, m);
  for (const m of text.matchAll(/\b(20\d{2})-(\d{2})\b(?!-)/g)) if (+m[2] >= 1 && +m[2] <= 12) add(`${m[1]}-${m[2]}`, m);
  for (const m of text.matchAll(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(?:of|ya))?\\s+(${MON})\\b`, "gi"))) if (okDay(2024, MONTHS[m[2].toLowerCase()], +m[1])) add(`--${p2(MONTHS[m[2].toLowerCase()])}-${p2(+m[1])}`, m);
  return out.sort((a, b) => a.index - b.index);
}

export const isRealDate = (d: string) => /^\d{4}-\d{2}-\d{2}$/.test(d) && okDay(+d.slice(0, 4), +d.slice(5, 7), +d.slice(8));

/** Do two dates say the same thing at the precision each one gives? */
export function sameDate(a: string, b: string): boolean {
  if (a === b) return true;
  if (a.startsWith("--")) return b.length === 10 && !b.startsWith("--") && b.slice(4) === a.slice(1);
  if (b.startsWith("--")) return sameDate(b, a);
  if (a.length === 7) return b.startsWith(a);
  return false; // a full date is not supported by a source that gives only the month
}

// ---------- people ----------
const TITLE = "(?:Mr|Mrs|Ms|Miss|Dr|Prof|Hon|Adv|Advocate|Counsel|Wakili|Bw|Bi|Bwana|Bibi)\\.?";
const NOT_NAMES = new Set(
  (
    "The A An In On At By For From To Of And Or But If We You Your I It This That These Those Please Dear Yours Re Ref Reference Subject Date Complaint Complaints Complainant Advocate Advocates Commission Act Section Rule Rules Order Law Society Kenya Office Attorney General State Department Court High Supreme Appeal Magistrate Magistrates Tribunal Disciplinary Officer Supervisor County Nairobi Mombasa Kisumu Nakuru Eldoret Thika Kiambu Machakos Nyeri Meru Kakamega Kisii Garissa Uasin Gishu January February March April May June July August September October November December Januari Februari Machi Aprili Mei Juni Julai Agosti Septemba Oktoba Novemba Desemba Monday Tuesday Wednesday Thursday Friday Saturday Sunday Faithfully Sincerely Regards Thank Thanks Kindly Payment Payments Receipt Receipts Fee Fees Agreement Letter Bank Statement Slip Mpesa M-Pesa PESA KSh KES Kshs LSK ACC Sale Transfer Title Deed Client Account Outcome Issues Response Reply Notice Note Huduma Centre Tume Malalamiko Mawakili Ndugu Tafadhali Mlalamikaji Wako Mwaminifu Yako Kuhusu Lands Land Registry Ministry Employment Labour Relations Constitution Constitutional Republic Practice Remuneration Mr Mrs Ms Miss Dr Prof Hon Adv Counsel Wakili Bw Bi Bwana Bibi HakiLens Annex Appendix Item Items According Documents Document Records Engagement Civil Suit Case No Number"
  ).split(/\s+/),
);

/** People named in the text: after a title, or two or more capitalised words that are not office or place words. */
export function people(text: string): Found<string>[] {
  const out: Found<string>[] = [];
  const W = "[A-Z][a-z'’]+(?:-[A-Z][a-z]+)?|[A-Z]\\.";
  const add = (raw: string, index: number) => {
    const words = raw.split(/\s+/);
    let i = 0;
    let j = words.length;
    const skip = (w: string) => NOT_NAMES.has(w.replace(/[.,]$/, ""));
    while (i < j && skip(words[i])) i++;
    while (j > i && skip(words[j - 1])) j--;
    const name = words.slice(i, j).join(" ");
    return { name, count: j - i, index: index + (i ? words.slice(0, i).join(" ").length + 1 : 0) };
  };
  for (const m of text.matchAll(new RegExp(`\\b${TITLE}[ \\t]+((?:${W})(?:[ \\t]+(?:${W})){0,3})`, "g"))) {
    const a = add(m[1], m.index! + m[0].length - m[1].length);
    if (a.count >= 1 && a.name.replace(/[^A-Za-z]/g, "").length > 2) out.push({ value: a.name, raw: a.name, index: a.index });
  }
  for (const m of text.matchAll(new RegExp(`(?:${W})(?:[ \\t]+(?:${W})){1,3}`, "g"))) {
    const a = add(m[0], m.index!);
    if (a.count >= 2 && !out.some((o) => a.index < o.index + o.raw.length && o.index < a.index + a.name.length)) out.push({ value: a.name, raw: a.name, index: a.index });
  }
  return out.sort((a, b) => a.index - b.index);
}

export const nameTokens = (s: string | null | undefined) =>
  (s ?? "").toLowerCase().normalize("NFKD").replace(/[^a-z\s'-]/g, " ").split(/[\s-]+/).map((w) => w.replace(/'/g, "")).filter((w) => w.length > 1);

/** Similar enough to be the same person or firm: most of the shorter name's words are in the longer one. */
export function sameName(a: string | null | undefined, b: string | null | undefined): boolean {
  const x = new Set(nameTokens(a).filter((w) => !TITLE_WORDS.has(w)));
  const y = new Set(nameTokens(b).filter((w) => !TITLE_WORDS.has(w)));
  if (!x.size || !y.size) return false;
  const [s, l] = x.size <= y.size ? [x, y] : [y, x];
  const hit = [...s].filter((w) => [...l].some((v) => v === w || (w.length > 4 && v.length > 4 && editDistance(v, w) <= 1))).length;
  return hit / s.size >= (s.size === 1 ? 1 : 0.6) && hit >= Math.min(2, s.size);
}
const TITLE_WORDS = new Set("mr mrs ms miss dr prof hon adv advocate advocates counsel wakili and co company associates llp partners the".split(" "));

export function editDistance(a: string, b: string): number {
  const d = Array.from({ length: a.length + 1 }, (_, i) => [i, ...new Array(b.length).fill(0)]);
  for (let j = 0; j <= b.length; j++) d[0][j] = j;
  for (let i = 1; i <= a.length; i++) for (let j = 1; j <= b.length; j++) d[i][j] = Math.min(d[i - 1][j] + 1, d[i][j - 1] + 1, d[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
  return d[a.length][b.length];
}

// ---------- contact details ----------
export function contacts(text: string): Found<string>[] {
  const out: Found<string>[] = [];
  for (const m of text.matchAll(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi)) out.push({ value: m[0].toLowerCase(), raw: m[0], index: m.index! });
  for (const m of text.matchAll(/(?:\+?254|0)[\s-]?[17]\d{2}[\s-]?\d{3}[\s-]?\d{3}\b/g)) out.push({ value: m[0].replace(/\D/g, "").slice(-9), raw: m[0], index: m.index! });
  return out;
}

/** Sentences and list lines, with their place in the text. */
export function sentences(text: string): { text: string; index: number; list: boolean; para: number }[] {
  const out: { text: string; index: number; list: boolean; para: number }[] = [];
  let at = 0;
  let para = 0;
  for (const line of text.split("\n")) {
    if (!line.trim()) para++;
    const list = /^\s*(?:[-•*]|\(?\d{1,2}[.)]|\(?[a-z][.)])\s+/.test(line);
    let k = 0;
    // Not after "Mr.", "KSh.", "No.", an initial, or a number's own full stop inside a list marker.
    for (const m of line.matchAll(/(?<!\b(?:Mr|Mrs|Ms|Dr|Prof|Hon|Adv|Bw|Bi|No|Ksh|KSh|Kshs|Shs|Sh|para|s|Cap|vs|v|[A-Z]))[.!?](?=\s+[^a-z\s])/g)) {
      const end = m.index! + 1;
      if (list && k === 0 && /^\s*\(?\w{1,2}\.$/.test(line.slice(0, end))) continue;
      if (line.slice(k, end).trim()) out.push({ text: line.slice(k, end).trim(), index: at + k, list, para });
      k = end;
    }
    if (line.slice(k).trim()) out.push({ text: line.slice(k).trim(), index: at + k, list, para });
    at += line.length + 1;
  }
  return out;
}
