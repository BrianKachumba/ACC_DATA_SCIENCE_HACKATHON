// The evidence desk. Every paper is read twice, independently, and a field is filled in only when
// both readings agree; anything else goes to the officer with both answers side by side. Then the
// confirmed papers are matched to the payments the complainant describes.
//
// The two readings are as different as we can make them, because two copies of the same reader
// make the same mistakes: for a PDF with text, one reading is the AI and the other is the rule
// reader below, which uses no AI at all; for a photo, two different models with different
// instructions. Pure functions here; the AI calls are in lib/staff/evidence-ai.ts.
import { z } from "zod";
import { amounts, dates, ksh, sameDate, sameName } from "./values";
import type { Fact } from "./ledger";

export const DOC_TYPES = ["receipt", "mobile_money", "bank_slip", "fee_note", "agreement", "letter", "other"] as const;
export type DocType = (typeof DOC_TYPES)[number];
export const DOC_LABEL: Record<DocType, string> = { receipt: "Receipt", mobile_money: "M-Pesa message", bank_slip: "Bank slip", fee_note: "Fee note", agreement: "Fee agreement", letter: "Letter", other: "Other paper" };
/** Papers that show money moved. A fee note only asks for it; an agreement only promises it. */
export const PROVES_PAYMENT: DocType[] = ["receipt", "mobile_money", "bank_slip"];

export const Reading = z.object({
  doc_type: z.enum(DOC_TYPES).catch("other"),
  amount: z.number().positive().nullable().catch(null),
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().catch(null),
  payer: z.string().max(120).nullable().catch(null),
  payee: z.string().max(120).nullable().catch(null),
  ref: z.string().max(60).nullable().catch(null),
});
export type Reading = z.infer<typeof Reading>;
export type Field = keyof Reading;
export const FIELDS: Field[] = ["doc_type", "amount", "date", "payer", "payee", "ref"];
export const FIELD_LABEL: Record<Field, string> = { doc_type: "Type", amount: "Amount", date: "Date", payer: "Paid by", payee: "Paid to", ref: "Number" };

export type Agreement = { agreed: Reading; check: Field[]; both_empty: Field[] };

const cleanRef = (s: string) => s.toUpperCase().replace(/[^A-Z0-9]/g, "");
export function fieldAgrees(f: Field, a: Reading, b: Reading): boolean {
  const x = a[f];
  const y = b[f];
  if (x == null || y == null) return x == null && y == null;
  if (f === "amount") return x === y;
  if (f === "payer" || f === "payee") return sameName(String(x), String(y));
  if (f === "ref") return cleanRef(String(x)) === cleanRef(String(y));
  return x === y;
}

/** Keep what both readings say; list what the officer must look at. */
export function agree(a: Reading, b: Reading): Agreement {
  const agreed: Record<string, unknown> = {};
  const check: Field[] = [];
  const both_empty: Field[] = [];
  for (const f of FIELDS) {
    if (fieldAgrees(f, a, b)) {
      // For names, keep the fuller of the two.
      agreed[f] = (f === "payer" || f === "payee") && a[f] && b[f] ? (String(a[f]).length >= String(b[f]).length ? a[f] : b[f]) : a[f];
      if (a[f] == null) both_empty.push(f);
    } else {
      agreed[f] = f === "doc_type" ? "other" : null;
      check.push(f);
    }
  }
  return { agreed: agreed as Reading, check, both_empty };
}

// ---------- the rule reader (no AI) ----------
const line = (t: string, re: RegExp) => t.match(re)?.[1]?.replace(/\s+/g, " ").replace(/[.\s:_-]+$/, "").trim() || null;
const NAME = "([A-Za-z][A-Za-z'’.& ]{2,60}?)";

export function ruleRead(text: string): Reading {
  const t = text.replace(/\r/g, "").replace(/[ \t]+/g, " ");
  const low = t.toLowerCase();
  // M-Pesa: "SJK3ABC123 Confirmed. Ksh80,000.00 sent to JOHN KILONZO 0712345678 on 14/8/26 at 3:15 PM."
  const mp = t.match(/\b([A-Z0-9]{8,12})\s+Confirmed\.?\s*(?:on [\d/]+ at [\d: APM]+)?\s*(?:Ksh|KES)\s?([\d,]+(?:\.\d{2})?)\s+(?:sent|paid) to\s+(.+?)(?:\s+(?:for account|0\d{9}|\+?254\d+)|\.?\s+on\s)[^]*?(?:on )?(\d{1,2}\/\d{1,2}\/\d{2,4})/i);
  if (mp) return { doc_type: "mobile_money", ref: mp[1].toUpperCase(), amount: Number(mp[2].replace(/,/g, "")) || null, payee: mp[3].trim().replace(/\.$/, ""), payer: null, date: dates(mp[4])[0]?.value ?? null };

  const doc_type: DocType = /\b(official receipt|receipt no|cash receipt|receipt)\b/.test(low) && !/fee note|invoice/.test(low.slice(0, 120))
    ? "receipt"
    : /\b(deposit slip|paying.?in slip|bank slip|cash deposit|funds transfer|rtgs|transaction advice)\b/.test(low)
      ? "bank_slip"
      : /\b(fee note|invoice|bill of costs|our fees)\b/.test(low)
        ? "fee_note"
        : /\b(engagement|fee agreement|retainer|agree(?:s|d)? to pay)\b/.test(low)
          ? "agreement"
          : /\bdear\b|\byours (?:faithfully|sincerely)\b/.test(low)
            ? "letter"
            : "other";

  // Amount: a labelled total first, then the largest amount on the paper.
  const labelled = [...t.matchAll(/\b(?:grand total|total(?: due| paid| amount)?|amount(?: paid| received| deposited)?|sum of|being)\b[^\n\d]{0,40}((?:ksh?s?|kes|shs?)?\.?\s*[\d,]+(?:\.\d{2})?(?:\s*\/[=-])?)/gi)]
    .map((m) => amounts(m[1])[0]?.value ?? (Number(m[1].replace(/[^\d.]/g, "")) || 0))
    .filter((x) => x >= 100);
  const all = amounts(t).map((a) => a.value);
  const amount = labelled.length ? labelled[labelled.length - 1] : all.length ? Math.max(...all) : null;

  const dated = line(t, /\b(?:date|dated|tarehe)\b\s*[:.]?\s*([^\n]{6,30})/i);
  const full = (xs: string[]) => xs.find((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) ?? null;
  const date = (dated && full(dates(dated).map((d) => d.value))) || full(dates(t).map((d) => d.value));

  const payer = line(t, new RegExp(`\\b(?:received (?:with thanks )?from|paid by|deposited by|depositor|payer|client|from|sender)(?: name)?\\s*[:.]?\\s*${NAME}(?=\\s*(?:\\n|$|the sum|a sum|kes|ksh|on |of |,|\\d))`, "i"));
  const payee =
    line(t, new RegExp(`\\b(?:paid to|pay to|payee|account name|a\\/c name|beneficiary|in favour of|credit to)\\s*[:.]?\\s*${NAME}(?=\\s*(?:\\n|$|,|\\d))`, "i")) ??
    // a receipt or fee note is headed with the firm that issued it
    (["receipt", "fee_note"].includes(doc_type) ? line(t, /^\s*([A-Z][A-Za-z'’.& ]{2,60}?(?:Advocates?|& Co\.?|LLP|Associates|Law)[A-Za-z. ]*)\s*$/m) : null);
  const ref = line(t, /\b(?:receipt|fee note|invoice|ref(?:erence)?|slip|transaction|txn|serial)\s*(?:no|number|id|#)?\s*[.:#]*\s*([A-Z]{0,5}[-/]?\d[A-Z0-9/-]{1,18})\b/i);
  return { doc_type, amount, date, payer, payee, ref };
}

// ---------- matching papers to what the complainant says was paid ----------
const REACHED = /\b(paid|pays?|deposited|gave|given|sent|transferred|handed|remitted|nililipa|alilipa|nilimpa)\b/i;
const NOT_PAYMENT = /\b(fee note|invoice|quoted|agreed (?:a )?fee|asked (?:him|her|me|them|for)|demand|wants?|requires?|must (?:first )?pay|before (?:releasing|he|she)|worth|valued|wages|received [^.]{0,30} by bank|offered|promised|not paid|never paid|unpaid|balance of)\b/i;

export type ClaimedPayment = { factIds: string[]; amount: number; date: string | null; text: string };
export function claimedPayments(ledger: Fact[]): ClaimedPayment[] {
  const out: ClaimedPayment[] = [];
  for (const f of ledger) {
    if (f.who !== "complainant" || f.kind === "issue" || f.kind === "outcome") continue;
    if (!REACHED.test(f.text) || NOT_PAYMENT.test(f.text)) continue;
    const own = f.kind === "claim" ? f.date : null;
    const date = dates(f.text).find((d) => d.value.length === 10)?.value ?? own;
    for (const a of amounts(f.text)) {
      // The timeline and the complaint often describe the same payment twice.
      const same = out.find((o) => o.amount === a.value && (!o.date || !date || sameDate(o.date, date) || sameDate(date, o.date)));
      if (same) {
        same.factIds.push(f.id);
        same.date ??= date;
      } else out.push({ factIds: [f.id], amount: a.value, date, text: f.text });
    }
  }
  return out;
}

export type Paper = { id: string; name: string; fields: Reading };
export type Reconciliation = {
  matched: { payment: ClaimedPayment; paper: Paper; daysApart: number | null }[];
  noPaper: ClaimedPayment[];
  extraPapers: Paper[];
  duplicates: { paper: Paper; of: string }[];
  claimedTotal: number;
  shownTotal: number;
  gap: number;
  sentence: string;
};

const daysBetween = (a: string | null, b: string | null) => (a && b && a.length === 10 && b.length === 10 ? Math.abs(Math.round((Date.parse(a) - Date.parse(b)) / 86_400_000)) : null);

export function reconcile(payments: ClaimedPayment[], papers: Paper[]): Reconciliation {
  // The same paper twice must not count twice.
  const duplicates: Reconciliation["duplicates"] = [];
  const unique: Paper[] = [];
  for (const p of papers.filter((x) => PROVES_PAYMENT.includes(x.fields.doc_type) && x.fields.amount != null)) {
    const twin = unique.find((u) => {
      const a = u.fields;
      const b = p.fields;
      if (a.ref && b.ref) return cleanRef(a.ref) === cleanRef(b.ref) && a.amount === b.amount;
      return a.amount === b.amount && !!a.date && a.date === b.date && a.doc_type === b.doc_type;
    });
    if (twin) duplicates.push({ paper: p, of: twin.name });
    else unique.push(p);
  }
  // Same amount, then the closest date: smallest gap first, each paper and payment used once.
  const pairs = payments.flatMap((pay, i) => unique.map((doc, j) => ({ i, j, gap: daysBetween(pay.date, doc.fields.date), ok: pay.amount === doc.fields.amount })));
  pairs.sort((a, b) => (a.gap ?? 40) - (b.gap ?? 40));
  const usedP = new Set<number>();
  const usedD = new Set<number>();
  const matched: Reconciliation["matched"] = [];
  for (const x of pairs) {
    if (!x.ok || usedP.has(x.i) || usedD.has(x.j) || (x.gap !== null && x.gap > 60)) continue;
    usedP.add(x.i);
    usedD.add(x.j);
    matched.push({ payment: payments[x.i], paper: unique[x.j], daysApart: x.gap });
  }
  const noPaper = payments.filter((_, i) => !usedP.has(i));
  const extraPapers = unique.filter((_, j) => !usedD.has(j));
  const claimedTotal = payments.reduce((a, p) => a + p.amount, 0);
  const shownTotal = matched.reduce((a, m) => a + m.payment.amount, 0);
  const gap = claimedTotal - shownTotal;
  const n = (k: number, w: string) => `${k} ${w}${k === 1 ? "" : "s"}`;
  const sentence = !payments.length
    ? "The complaint describes no payment with an amount."
    : `The complainant describes ${n(payments.length, "payment")} totalling ${ksh(claimedTotal)}. Papers on file show ${matched.length ? `${ksh(shownTotal)} across ${n(matched.length, "payment")}` : "none of it"}.${gap > 0 ? ` ${ksh(gap)} has no paper yet.` : " Every payment has a paper."}${extraPapers.length ? ` ${n(extraPapers.length, "paper")} ${extraPapers.length === 1 ? "matches" : "match"} no payment described.` : ""}`;
  return { matched, noPaper, extraPapers, duplicates, claimedTotal, shownTotal, gap, sentence };
}
