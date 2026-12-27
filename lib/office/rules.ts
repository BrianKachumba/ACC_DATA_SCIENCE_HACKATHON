// Office rules a supervisor writes in plain words. Words become a small strict rule; code (never
// the AI) reads the rule back as a sentence, and the supervisor approves that sentence. Anything
// the system cannot enforce is named, not quietly ignored.
import { z } from "zod";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { amounts, ksh } from "@/lib/staff/values";

export const RuleWhen = z
  .object({
    categories: z.array(z.enum(COMPLAINT_CATEGORIES)).min(1).nullish(),
    amount_over: z.number().positive().nullish(),
    counties: z.array(z.string().min(2).max(40)).min(1).nullish(),
    urgency: z.enum(["high", "medium", "low"]).nullish(),
    language: z.enum(["en", "sw"]).nullish(),
    channel: z.enum(["portal", "email", "letter", "walk_in", "phone"]).nullish(),
    /** This many complaints or more on file about the same advocate. */
    same_advocate_at_least: z.number().int().min(2).max(50).nullish(),
    /** Due in this many days or fewer (overdue counts). */
    due_within_days: z.number().int().min(0).max(90).nullish(),
    unassigned: z.literal(true).nullish(),
  })
  .strict();
export const RuleThen = z.enum(["flag_supervisor", "senior_only", "check_letters", "check_before_closing"]);
export type RuleThen = z.infer<typeof RuleThen>;
export const OfficeRule = z.object({ when: RuleWhen, then: z.array(RuleThen).min(1).max(4) }).strict();
export type OfficeRule = z.infer<typeof OfficeRule>;
export const RuleDraft = z.object({ rules: z.array(OfficeRule).max(5), cannot: z.array(z.string().max(200)).max(5) });
export type RuleDraft = z.infer<typeof RuleDraft>;

export const THEN_TEXT: Record<RuleThen, string> = {
  flag_supervisor: "show it to the supervisor",
  senior_only: "give it only to a senior officer",
  check_letters: "a supervisor approves every letter to the advocate",
  check_before_closing: "a supervisor checks it before it is marked resolved or referred",
};
const CHANNEL: Record<string, string> = { portal: "filed online", email: "received by email", letter: "received by letter", walk_in: "from a walk-in", phone: "received by phone" };
const list = (xs: string[], w = "or") => (xs.length > 1 ? `${xs.slice(0, -1).join(", ")} ${w} ${xs[xs.length - 1]}` : xs[0]);
const present = (w: OfficeRule["when"]) => Object.entries(w).filter(([, v]) => v !== null && v !== undefined);

/** The sentence the supervisor approves. Written from the rule by code, so it is exactly what is enforced. */
export function readBack(r: OfficeRule): string {
  const w = r.when;
  const parts = [
    w.categories && `is about ${list(w.categories.map((c) => c.toLowerCase()))}`,
    w.amount_over && `mentions more than ${ksh(w.amount_over)}`,
    w.counties && `comes from ${list(w.counties)}`,
    w.urgency && `is ${w.urgency} urgency`,
    w.language && `is in ${w.language === "sw" ? "Kiswahili" : "English"}`,
    w.channel && `was ${CHANNEL[w.channel]}`.replace("was from", "came from"),
    w.same_advocate_at_least && `names an advocate who has ${w.same_advocate_at_least} or more complaints on file`,
    w.due_within_days != null && `is due within ${w.due_within_days} days`,
    w.unassigned && "has no officer yet",
  ].filter(Boolean) as string[];
  const cond = parts.length ? `When a complaint ${list(parts, "and")}` : "For every complaint";
  return `${cond}: ${list(r.then.map((t) => THEN_TEXT[t]), "and")}.`;
}

export type RuleFacts = { category: string | null; amount: number; county: string | null; urgency: string; language: string; channel: string; sameAdvocate: number; daysToDue: number | null; assigned: boolean };
export function ruleApplies(r: OfficeRule, f: RuleFacts): boolean {
  const w = r.when;
  if (w.categories && !w.categories.includes(f.category as never)) return false;
  if (w.amount_over && !(f.amount > w.amount_over)) return false;
  if (w.counties && !w.counties.some((c) => c.toLowerCase() === (f.county ?? "").toLowerCase())) return false;
  if (w.urgency && f.urgency !== w.urgency) return false;
  if (w.language && f.language !== w.language) return false;
  if (w.channel && f.channel !== w.channel) return false;
  if (w.same_advocate_at_least && f.sameAdvocate < w.same_advocate_at_least) return false;
  if (w.due_within_days != null && (f.daysToDue === null || f.daysToDue > w.due_within_days)) return false;
  if (w.unassigned && f.assigned) return false;
  return true;
}

// ---------- reading plain words without the AI ----------
export const COUNTY_NAMES = "Mombasa Kwale Kilifi Lamu Garissa Wajir Mandera Marsabit Isiolo Meru Embu Kitui Machakos Makueni Nyandarua Nyeri Kirinyaga Kiambu Turkana Samburu Nandi Baringo Laikipia Nakuru Narok Kajiado Kericho Bomet Kakamega Vihiga Bungoma Busia Siaya Kisumu Migori Kisii Nyamira Nairobi".split(" ").concat(["Uasin Gishu", "Trans Nzoia", "West Pokot", "Homa Bay", "Tana River", "Taita Taveta", "Tharaka Nithi", "Elgeyo Marakwet", "Murang'a"]);
const CATEGORY_WORDS: [RegExp, string][] = [
  [/\b(client[- ]money|money|funds|deposit)\b/i, "Handling of client money"],
  [/\b(fees?|overcharg\w+|billing)\b/i, "Fees or overcharging"],
  [/\b(delay\w*|failure to act|no action|inaction)\b/i, "Delay or failure to act"],
  [/\b(communicat\w+|not answering|silence|no updates?)\b/i, "Failure to communicate"],
  [/\bconflicts? of interest\b/i, "Conflict of interest"],
  [/\b(misconduct|negligen\w+)\b/i, "Professional misconduct or negligence"],
  [/\b(release|withheld|withholding)\b[^.]{0,20}\b(files?|documents?)\b|\b(files?|documents?) not released\b/i, "Failure to release client file or documents"],
];
const NUMBER_WORD: Record<string, number> = { two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, ten: 10, fourteen: 14 };
const num = (s: string) => NUMBER_WORD[s.toLowerCase()] ?? Number(s);
/** Things supervisors might ask for that nothing here can enforce. */
const CANNOT: [RegExp, string][] = [
  [/\b(weekends?|monday|tuesday|wednesday|thursday|friday|saturday|sunday|office hours|after \d+ ?(?:am|pm))\b/i, "a rule by day or time"],
  [/\b(reject|dismiss|throw out|close|decline|delete)\b (?:it |them |all |any |every )|\b(reject|dismiss|close|decline|delete|decide)\b[^.]{0,40}\bautomatic\w*|\bautomatic\w*\b[^.]{0,30}\b(reject|dismiss|close|decline|delete|decide)/i, "deciding or closing a complaint automatically"],
  [/\b(suspend|strike off|punish|fine|penalise|discipline) \b/i, "acting against an advocate"],
  [/\b(slow|lazy|best|worst|fastest|slowest) officers?\b|\brank\b[^.]*\bofficers?\b/i, "ranking or scoring officers"],
  [/\b(tribe|ethnic\w*|religion|religious|gender|women|men|muslims?|christians?)\b/i, "treating people differently by who they are"],
  [/\b(rich|poor|important|vip|famous|influential|politician\w*)\b/i, "treating people differently by status"],
];

/** A small rule-based reader for the usual phrasings; the AI handles freer wording. */
export function parseRuleText(text: string): RuleDraft {
  const rules: OfficeRule[] = [];
  const cannot: string[] = [];
  for (const [re, what] of CANNOT) if (re.test(text) && !cannot.includes(what)) cannot.push(what);
  const banned = /automatically$|advocate$|officers$|they are$|status$/;
  // "…, and give repeat advocates to senior officers": each clause with its own action is a rule.
  const clauses = text.replace(/^when\b([^,]*), (?=a senior|give|send|show|tell|flag)/i, "$1 ").split(/[.;]\s*|,?\s+(?:and|also)\s+(?=(?:give|send|show|flag|tell|have|let|make|get|a supervisor|i want|i must)\b)/i).filter((x) => x.trim().length > 5);
  for (const c of clauses) {
    if (CANNOT.some(([re, what]) => re.test(c) && (banned.test(what) || what === "a rule by day or time"))) continue;
    const then: RuleThen[] = [];
    if (/\bsenior\b/i.test(c)) then.push("senior_only");
    if (/\b(letters?|notices?)\b/i.test(c) && /\b(approve|check|see|sign|review|through me|my approval|without my)\b/i.test(c)) then.push("check_letters");
    if (/\b(before (?:closing|it is closed|they are closed|resolving|resolved|marking|it is resolved|they are resolved)|closing|closed|resolved)\b/i.test(c) && /\b(check|approve|see|review|me|supervisor)\b/i.test(c) && !then.includes("check_letters")) then.push("check_before_closing");
    if (!then.length && /\b(send|sent|show|shown|flag|flagged|tell|told|alert|notify|bring|brought|need to see|want to see|let me|i want to|i must|refer|escalate)\b/i.test(c)) then.push("flag_supervisor");
    if (!then.length) continue;
    const when: OfficeRule["when"] = {};
    const cats = CATEGORY_WORDS.filter(([re]) => re.test(c)).map(([, k]) => k);
    if (cats.length) when.categories = cats as never;
    const over = c.match(/\b(?:over|above|more than|exceeding|at least|from)\s+([^;?]{2,30})/i);
    const amt = over ? (amounts(over[1])[0]?.value ?? null) : null;
    if (amt) when.amount_over = amt;
    const counties = COUNTY_NAMES.filter((k) => new RegExp(`\\b${k}\\b`, "i").test(c));
    if (counties.length) when.counties = counties;
    if (/\b(urgent|high[- ]urgency|high priority)\b/i.test(c)) when.urgency = "high";
    if (/\b(kiswahili|swahili)\b/i.test(c)) when.language = "sw";
    if (/\bwalk[- ]?ins?\b/i.test(c)) when.channel = "walk_in";
    else if (/\b(?:by|from|received by) (?:email|letter|phone)\b/i.test(c)) when.channel = c.match(/\b(?:by|from) (email|letter|phone)\b/i)![1].toLowerCase() as "email";
    const same = c.match(/\b(\d+|two|three|four|five)\s*(?:or more|\+)?\s*(?:or more )?(?:complaints?|people complain|clients complain)\b/i);
    if (same && /\badvocates?\b/i.test(c)) when.same_advocate_at_least = Math.max(2, num(same[1]));
    else if (/\brepeat(?:ed)?\b[^.]{0,20}\badvocates?\b|\badvocates?\b[^.]{0,40}\b(?:repeat|several|many)\b/i.test(c)) when.same_advocate_at_least = 3;
    const due = c.match(/\b(?:due|deadline)\b[^.]{0,25}?\b(\d+|two|three|five|seven|ten|fourteen|a) (days?|weeks?)\b/i) ?? c.match(/\b(\d+|two|three|five|seven|ten|a) (days?|weeks?)\b[^.]{0,20}\b(?:due|deadline|left)\b/i);
    if (due) when.due_within_days = (due[1].toLowerCase() === "a" ? 1 : num(due[1])) * (/week/i.test(due[2]) ? 7 : 1);
    if (/\b(unassigned|no officer|not assigned)\b/i.test(c)) when.unassigned = true;
    if (!present(when).length && !/\b(every|all|any)\b/i.test(c)) continue;
    rules.push({ when, then });
  }
  return { rules, cannot };
}

/** The same rule, whichever way it was written: used to score the readers. */
export function sameRule(a: OfficeRule, b: OfficeRule): boolean {
  const key = (r: OfficeRule) => JSON.stringify([present(r.when).map(([k, v]) => [k, Array.isArray(v) ? [...v].sort() : v]).sort((x, y) => (String(x[0]) < String(y[0]) ? -1 : 1)), [...r.then].sort()]);
  return key(a) === key(b);
}
