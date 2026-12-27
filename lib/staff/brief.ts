// The case brief: what is claimed, what the advocate answered, and what is still open.
//
// matchReply() is a small transparent model, not an AI call: for each thing the complainant says
// it finds the sentence of the reply that talks about the same thing (IDF-weighted word overlap
// with shared amounts and dates), then reads whether that sentence accepts or disputes it. When
// the AI is available it writes the brief, but every point must cite facts on the file and is
// dropped if its numbers or dates are not in the facts it cites (checkBrief below).
import { z } from "zod";
import { amounts, dates, sameDate } from "./values";
import { factAmounts, factDates, splitText, type Fact } from "./ledger";

export type Stance = "agreed" | "disputed" | "not_answered";
export const STANCE_LABEL: Record<Stance, string> = { agreed: "Both sides agree", disputed: "Disputed", not_answered: "Not answered yet" };

// Words that mean the same thing in these files are read as one.
const SAME: string[][] = [
  ["money", "cash", "funds", "proceeds", "price", "deposit", "sum"],
  ["pay", "paid", "payment", "received", "receive", "remit"],
  ["receipt", "receipts"],
  ["file", "filed", "files", "suit", "plaint", "filing"],
  ["inform", "informed", "told", "tell", "call", "called", "calls", "message", "text", "update", "notified", "communicate", "phone"],
  ["fee", "fees", "charge", "charged"],
  ["hearing", "adjourned", "adjournment", "court"],
  ["attend", "attended", "absent", "appear", "appeared"],
  ["act", "acted", "acts", "represent", "represented", "acting"],
  ["agreement", "agreed", "contract", "written", "signed"],
  ["release", "released", "return", "returned", "hand", "handed"],
  ["delay", "delayed", "completed", "complete", "late"],
  ["office", "visited", "came", "visit"],
  ["statement", "account", "breakdown", "accounts"],
  ["judgment", "ruling", "judgement"],
  ["appeal", "appealed"],
  ["copy", "copies", "documents", "document"],
];
const GROUP = new Map(SAME.flatMap((g, i) => g.map((w) => [w, `#${i}`] as const)));
const STOP = new Set(
  "the a an and or of to in on at by for from with as is was were are be been being has have had it its this that these those he she they him his her them their you your i my me we our us not no never none did do does done but because so if when which who will would could can should may any all also after before since until than then there here out up into about over same once only always very complainant advocate client clients advocates commission states stated says said".split(" "),
);
const stem = (w: string) => w.replace(/(?:ing|ed|es|s)$/, "");
function terms(t: string): string[] {
  return t.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => GROUP.get(w) ?? stem(w));
}

const DENY = /\b(?:deny|denies|denied|dispute|not true|untrue|incorrect|not correct|false|wrong|never|no such|contrary|was not because|not because|and not|rather than|did not (?:receive|hold|agree|ask|refuse)|sio kweli|si kweli|nakanusha|napinga)\b/i;
const ACCEPT = /\b(?:i|we) (?:confirm|agree|accept|admit|acknowledge|apologise|apologize|regret)\b|\bit is (?:true|correct)\b|\bis correct\b|\b(?:nakubali|ni kweli|naomba radhi)\b/i;
const NEG = /\b(?:no|not|never|without|none|nothing|n't|refused|failed|cannot|could not|has not|did not|was not|were not|hakuna|haja\w*|haku\w*)\b/i;
/** Weights and threshold were set on tests/ai-evals/replies-dev.json only. */
export const REPLY_MODEL = { threshold: 0.2, amount: 0.35, date: 0.25 };

export type Match = { stance: Stance; sentence: string | null; index: number | null; score: number };

export function matchReply(claims: string[], reply: string[], opts = REPLY_MODEL): Match[] {
  const docs = [...claims, ...reply].map((t) => new Set(terms(t)));
  const df = new Map<string, number>();
  for (const d of docs) for (const w of d) df.set(w, (df.get(w) ?? 0) + 1);
  const idf = (w: string) => Math.log((1 + docs.length) / (1 + (df.get(w) ?? 0))) + 1;
  const wsum = (xs: Iterable<string>) => [...xs].reduce((a, w) => a + idf(w), 0);
  return claims.map((claim) => {
    const c = new Set(terms(claim));
    const ca = amounts(claim).map((a) => a.value);
    const cd = dates(claim).map((d) => d.value);
    let best = { i: -1, score: 0 };
    reply.forEach((r, i) => {
      const w = new Set(terms(r));
      const shared = [...c].filter((x) => w.has(x));
      const lexical = shared.length ? wsum(shared) / Math.sqrt(wsum(c) * wsum(w)) : 0;
      const ra = amounts(r).map((a) => a.value);
      const rd = dates(r).map((d) => d.value);
      const score = lexical + (ca.some((x) => ra.includes(x)) ? opts.amount : 0) + (cd.some((x) => rd.some((y) => sameDate(x, y))) ? opts.date : 0);
      if (score > best.score) best = { i, score };
    });
    if (best.i < 0 || best.score < opts.threshold) return { stance: "not_answered", sentence: null, index: null, score: best.score };
    const s = reply[best.i];
    return { stance: readStance(claim, s), sentence: s, index: best.i, score: best.score };
  });
}

/** Does the sentence accept what is claimed, or contradict it? */
export function readStance(claim: string, s: string): Stance {
  if (DENY.test(s) && !ACCEPT.test(s)) return "disputed";
  const a = amounts(claim).map((x) => x.value);
  const b = amounts(s).map((x) => x.value);
  if (a.length && b.length && !a.some((x) => b.includes(x))) return "disputed";
  if (ACCEPT.test(s)) return "agreed";
  // "No receipt was given" answered by "a receipt was issued": one says it did not happen, the other that it did.
  return NEG.test(claim) !== NEG.test(s) ? "disputed" : "agreed";
}

// ---------- the brief ----------
export const BriefPoint = z.object({ text: z.string().min(1).max(400), refs: z.array(z.string().regex(/^F\d+$/)).max(6) });
export const BriefOutput = z.object({
  summary: z.array(BriefPoint).min(1).max(4),
  issues: z.array(z.object({ issue: z.string().min(1).max(200), complainant: BriefPoint, advocate: BriefPoint.nullable(), stance: z.enum(["agreed", "disputed", "not_answered"]) })).max(8),
  still_needed: z.array(BriefPoint).max(6),
});
export type Brief = z.infer<typeof BriefOutput>;

export type BriefCheck = { brief: Brief; dropped: { text: string; why: string }[] };

/** Is a point supported by the facts it cites? Every amount and date in it must be in those facts. */
export function pointProblem(p: z.infer<typeof BriefPoint>, facts: Map<string, Fact>, who?: Fact["who"][]): string | null {
  if (!p.refs.length) return "cites nothing";
  const cited = p.refs.map((r) => facts.get(r));
  if (cited.some((f) => !f)) return `cites ${p.refs.find((r) => !facts.get(r))}, which is not on the file`;
  const fs = cited as Fact[];
  if (who && !fs.some((f) => who.includes(f.who))) return "puts words in the wrong person's mouth";
  const am = fs.flatMap(factAmounts);
  for (const a of amounts(p.text)) if (!am.includes(a.value)) return `the amount ${a.raw} is not in the facts it cites`;
  const ds = fs.flatMap(factDates);
  for (const d of dates(p.text)) if (!ds.some((x) => sameDate(d.value, x))) return `the date ${d.raw} is not in the facts it cites`;
  return null;
}

/** Drop every AI point the file does not support. */
export function checkBrief(b: Brief, ledger: Fact[]): BriefCheck {
  const facts = new Map(ledger.map((f) => [f.id, f]));
  const dropped: BriefCheck["dropped"] = [];
  const keep = (p: z.infer<typeof BriefPoint>, who?: Fact["who"][]) => {
    const why = pointProblem(p, facts, who);
    if (why) dropped.push({ text: p.text, why });
    return !why;
  };
  return {
    brief: {
      summary: b.summary.filter((p) => keep(p)),
      issues: b.issues
        .filter((i) => keep(i.complainant, ["complainant"]))
        .map((i) => {
          const adv = i.advocate && keep(i.advocate, ["advocate"]) ? i.advocate : null;
          return { ...i, advocate: adv, stance: adv ? (i.stance === "not_answered" ? "disputed" : i.stance) : ("not_answered" as const) };
        }),
      still_needed: b.still_needed.filter((p) => !p.refs.length || keep(p)),
    },
    dropped,
  };
}

/** The brief built by rules: used when the AI is unavailable, and always shown as such. */
export function ruleBrief(ledger: Fact[], missing: string[]): Brief {
  const claims = ledger.filter((f) => f.who === "complainant" && !f.also && (f.kind === "claim" || f.kind === "issue"));
  const reply = ledger.filter((f) => f.who === "advocate");
  const m = matchReply(claims.map((c) => c.text), reply.map((r) => r.text));
  const issues = ledger.filter((f) => f.kind === "issue");
  const outcome = ledger.find((f) => f.kind === "outcome");
  const docs = ledger.filter((f) => f.who === "document");
  const summary = [...issues.slice(0, 2).map((f) => ({ text: f.text, refs: [f.id] })), ...(outcome ? [{ text: `Asks for: ${outcome.text}`, refs: [outcome.id] }] : []), ...(docs.length ? [{ text: `${docs.length} document${docs.length > 1 ? "s" : ""} confirmed on file.`, refs: docs.slice(0, 6).map((d) => d.id) }] : [])].slice(0, 4);
  return {
    summary: summary.length ? summary : claims.slice(0, 1).map((f) => ({ text: f.text, refs: [f.id] })),
    issues: claims.slice(0, 8).map((c, i) => ({
      issue: c.kind === "issue" ? "Issue raised" : (c.date ?? "Undated"),
      complainant: { text: c.text, refs: [c.id] },
      advocate: reply.length && m[i].index !== null ? { text: reply[m[i].index!].text, refs: [reply[m[i].index!].id] } : null,
      stance: reply.length ? m[i].stance : "not_answered",
    })),
    still_needed: missing.slice(0, 6).map((t) => ({ text: t.slice(0, 400), refs: [] })),
  };
}

export { splitText };
