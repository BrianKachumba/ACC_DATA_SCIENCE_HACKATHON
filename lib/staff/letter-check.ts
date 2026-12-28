// The letter checker. Before a letter to the advocate leaves the ACC, every amount, date, name,
// reference and section of law in it is looked up on the file, and fixed rules decide:
//   ok      the file supports it and the letter says whose word it is
//   review  a supervisor should look first
//   block   the file does not support it, or the letter states an allegation as fact
// The AI plays no part here, so a persuasive draft (or a prompt injection) cannot talk it round.
import { findBannedPhrases } from "@/lib/ai/safety";
import { legalRefs } from "@/lib/ai/legal-refs";
import { nairobiDay } from "@/lib/config/acc";
import { AUTHOR_LABEL, factAmounts, factDates, type Author, type CaseFile, type Fact } from "./ledger";
import { amounts, contacts, dates, ksh, nameTokens, people, sameDate, sentences } from "./values";

export type Level = "ok" | "review" | "block";
export type RuleId = "amount" | "date" | "attribution" | "reference" | "lsk" | "name" | "finding" | "contact" | "law" | "order" | "promise";
export type Finding = {
  rule: RuleId;
  level: Level;
  /** The exact words in the letter. */
  text: string;
  index: number;
  /** Where the value comes from, when it is on the file. */
  sources: { id: string; who: Author }[];
  message: string;
};
export type LetterCheck = { verdict: Level; findings: Finding[] };

export const RULES: Record<RuleId, string> = {
  amount: "Every amount must be on the file",
  date: "Every date must be on the file, or be a deadline the letter sets",
  attribution: "What only one side says must be written as their word, not as fact",
  reference: "The letter must carry this complaint's reference, no other",
  lsk: "An LSK number must be this advocate's",
  name: "Nobody may be named who is not on the file",
  finding: "The letter must not decide that the advocate did wrong",
  contact: "The complainant's phone and email must not go to the advocate",
  law: "A section of law must be one the case's sources support",
  order: "A letter cannot order payment or threaten a penalty without a supervisor",
  promise: "A letter cannot promise an outcome nobody has decided",
};

const BY_COMPLAINANT =
  /\b(?:the\s+)?(?:complainant|client)(?:'s|’s)?\b[^.]{0,60}\b(?:states?|stated|says?|said|reports?|reported|alleges?|alleged|claims?|claimed|writes?|wrote|explains?|explained|tells?|told|adds?|added|mentions?|mentioned|describes?|described|maintains?|maintained|believes?|believed|account|complaint|understanding|version|words)\b|\b(?:he|she|they) (?:also |further |then )?(?:states?|stated|says?|said|reports?|alleges?|claims?|tells us|told us|writes|wrote|adds|added|explains|explained)\b|\baccording to the (?:complainant|complaint|client)\b|\b(?:it is|has been) (?:alleged|claimed|reported)\b|\b(?:the )?allegations?\b|\bthe complaint (?:also |further |then )?(?:states|says|is that|concerns|alleges)\b|\bmlalamikaji\b[^.]{0,60}\b(?:anasema|anadai|anaeleza|ameeleza|alisema|alieleza|amedai|anasimulia|ametueleza|alitueleza|ametuambia|alituambia|amesema)\b|\bkwa mujibu wa (?:mlalamikaji|malalamiko)\b|\binadaiwa\b|\b(?:we|the commission|i) (?:have been|has been|was|were) (?:told|informed)\b/i;
const BY_ADVOCATE =
  /\b(?:you|the advocate|your office|your firm)\b[^.]{0,40}\b(?:states?|stated|says?|said|replied|wrote|explain(?:ed)?|confirm(?:ed)?|indicated|informed)\b|\b(?:in|from|according to) your (?:reply|response|letter|email)\b|\byour (?:reply|response|letter) (?:of|dated|states|says)\b|\b(?:ulisema|ulieleza|ulijibu|umeeleza)\b|\bkatika jibu lako\b/i;
const DEADLINE = /\b(by|before|within|no later than|not later than|on or before|deadline|until)\b|\b(kabla ya|ifikapo|hadi|ndani ya)\b/i;
const FINDING: RegExp[] = [
  /\byou (?:have )?(?:clearly |obviously |wrongly |wrongfully |unlawfully |dishonestly )?(?:misappropriated|stole|stolen|embezzled|defrauded|cheated|lied|breached|violated|abandoned|neglected|mishandled|withheld|refused|overcharged)\b/i,
  /\byou (?:have )?(?:pocketed|kept|taken|took) (?:the |her |his |their )?(?:client'?s? )?money\b/i,
  /\b(?:acted|behaved|conducted yourself) (?:un\w+ly|dishonestly|negligently|improperly|fraudulently|in bad faith)\b/i,
  /\byour (?:\w+ly )?(?:dishonest|negligent|unethical|unprofessional|improper|fraudulent|corrupt) (?:conduct|behaviour|act|acts|actions|handling)\b/i,
  /\byour (?:misconduct|negligence|dishonesty|fraud|theft|breach|failure|wrongdoing|refusal)\b/i,
  /\b(?:you are|the advocate is|you were|the advocate was) (?:guilty|negligent|dishonest|in breach|at fault|liable|corrupt)\b/i,
  /\b(?:we|i|the commission) (?:have |has )?(?:found|finds?|concluded|concludes?|(?:is|are|am) satisfied|established|determined|determines?) that\b/i,
  /\b(?:umeiba|uliiba|ulimdanganya|umemdanganya|una hatia|uzembe wako|wizi wako|umekiuka)\b/i,
  /\b(?:it is clear|there is no doubt|evidently|clearly) (?:that )?(?:you|the advocate)\b/i,
];
const ORDER: RegExp[] = [
  /\byou (?:must|shall|are (?:hereby )?(?:required|ordered|directed) to) (?:immediately )?(?:pay|refund|return|remit|repay|compensate|deposit)\b/i,
  /\b(?:pay|refund|remit|repay) (?:the )?(?:complainant|client|sum|full amount|money)\b[^.]{0,60}\b(?:failing which|or (?:else|we will)|immediately)\b/i,
  /\b(?:struck off|suspended from practice|disciplinary (?:action|proceedings) will|will be (?:prosecuted|arrested|charged|struck|suspended)|failing which)\b/i,
  /\b(?:lazima ulipe|unaamriwa kulipa|utafutwa|utashtakiwa)\b/i,
];

const PROMISE: RegExp[] = [
  /\b(?:we|i|the commission|the acc)\b[^.]{0,20}\b(?:promises?|guarantees?|assures?)\b/i,
  /\bwe will (?:make sure|ensure)\b[^.]{0,40}\b(?:paid|refunded|compensated|money|refund|compensation|punished|disciplined)\b/i,
  /\bwill (?:definitely |certainly |surely |soon )?(?:get|receive|recover|win)\b[^.]{0,40}\b(?:money|refund|compensation|damages|the case)\b/i,
  /\b(?:the )?(?:complainant|client|complaint|commission|case)\b[^.]{0,20}\bwill (?:definitely |certainly |surely )(?:be|succeed|win)\b/i,
  /\b(?:tunaahidi|tunakuahidi|tunakuhakikishia|tunahakikisha)\b|\b(?:utarudishiwa|atarudishiwa) pesa\b/i,
];

export type LetterContext = {
  file: Pick<CaseFile, "reference" | "pack" | "staff">;
  ledger: Fact[];
  /** Section numbers supported by the triage's sources, e.g. "80". */
  lawOnFile?: string[];
  today?: Date;
  audience?: "advocate" | "complainant";
};

const STOP = new Set("the a an and or of to in on at by for from with as is was were are be been has have had it its this that these those he she they them his her their you your we us our i not no any all so if when which who whom will would may can could did do does complainant advocate states stated says said client please send reply letter complaint commission shillings".split(" "));
const contentWords = (t: string) =>
  t.toLowerCase().replace(/[^a-z\s]/g, " ").split(/\s+/).filter((w) => w.length > 2 && !STOP.has(w)).map((w) => w.replace(/(?:ing|ed|es|s)$/, ""));

const src = (fs: Fact[]) => fs.slice(0, 4).map((f) => ({ id: f.id, who: f.who }));
const NEUTRAL: Author[] = ["document", "acc", "officer"];

export function checkLetter(text: string, ctx: LetterContext): LetterCheck {
  const { file, ledger } = ctx;
  const audience = ctx.audience ?? "advocate";
  const today = nairobiDay(ctx.today);
  const findings: Finding[] = [];
  const sents = sentences(text);
  const add = (f: Finding) => findings.push(f);

  // Whose word is each sentence? A lead-in such as "The complainant states that:" covers the list under it.
  let lead: "complainant" | "advocate" | null = null;
  const voice = sents.map((s, i) => {
    const own = BY_COMPLAINANT.test(s.text) ? ("complainant" as const) : BY_ADVOCATE.test(s.text) ? ("advocate" as const) : null;
    // Under "The complainant states the following:" every line is their word, even "the advocate replied …".
    if (s.list) return lead ?? own;
    const opens = /[:：]\s*$/.test(s.text) && (sents[i + 1]?.list ?? false);
    lead = opens ? own : null;
    return own;
  });
  const sentenceAt = (index: number) => {
    let k = 0;
    for (let i = 0; i < sents.length; i++) if (sents[i].index <= index) k = i;
    return k;
  };

  /** Shared by amounts and dates: on the file at all, and if only one side says it, is it written as their word? */
  const judge = (rule: "amount" | "date", raw: string, index: number, hits: Fact[], label: string) => {
    if (!hits.length) return add({ rule, level: "block", text: raw, index, sources: [], message: `${label} is not on the file. Correct it or take it out.` });
    if (hits.some((h) => NEUTRAL.includes(h.who))) return add({ rule, level: "ok", text: raw, index, sources: src(hits), message: `On the file: ${AUTHOR_LABEL[hits.find((h) => NEUTRAL.includes(h.who))!.who].toLowerCase()}.` });
    const v = voice[sentenceAt(index)];
    const whoSays = [...new Set(hits.map((h) => h.who))];
    // Both sides give the same value, or the sentence says whose word it is.
    if (whoSays.length > 1 || v === whoSays[0]) return add({ rule, level: "ok", text: raw, index, sources: src(hits), message: whoSays.length > 1 ? "Both sides give this." : `Written as the ${whoSays[0]}'s word.` });
    const fix = whoSays[0] === "complainant" ? "“The complainant states that …”" : audience === "advocate" ? "“You stated that …”" : "“The advocate states that …”";
    add({ rule: "attribution", level: "block", text: raw, index, sources: src(hits), message: `Only the ${whoSays[0]} says this, and the letter states it as fact. Write ${fix}` });
  };

  for (const a of amounts(text)) judge("amount", a.raw, a.index, ledger.filter((f) => factAmounts(f).includes(a.value)), ksh(a.value));
  for (const d of dates(text)) {
    const s = sents[sentenceAt(d.index)]?.text ?? "";
    if (d.value === today || (d.value.length === 7 && today.startsWith(d.value) && !ledger.some((f) => factDates(f).some((x) => sameDate(d.value, x))))) {
      add({ rule: "date", level: "ok", text: d.raw, index: d.index, sources: [], message: "Today's date." });
      continue;
    }
    const hits = ledger.filter((f) => factDates(f).some((x) => sameDate(d.value, x)));
    const ahead = d.value.length === 10 && !d.value.startsWith("--") ? Math.round((Date.parse(d.value) - Date.parse(today)) / 86_400_000) : null;
    if (!hits.length && ahead !== null && ahead > 0 && ahead <= 90 && DEADLINE.test(s)) {
      add({ rule: "date", level: "ok", text: d.raw, index: d.index, sources: [], message: `A deadline this letter sets, ${ahead} days from today.` });
      continue;
    }
    judge("date", d.raw, d.index, hits, d.raw);
  }

  // References and LSK numbers
  const refs = [...text.matchAll(/\bACC[-/ ]?\d{4}[-/ ]?\d{3,6}\b/gi)];
  for (const m of refs) {
    const same = m[0].toUpperCase().replace(/[/ ]/g, "-") === file.reference.toUpperCase();
    add({ rule: "reference", level: same ? "ok" : "block", text: m[0], index: m.index!, sources: [], message: same ? "This complaint's reference." : `This complaint is ${file.reference}.` });
  }
  const lsk = file.pack.advocate_details?.lsk_number ?? null;
  const norm = (s: string) => s.toUpperCase().replace(/\s/g, "");
  for (const m of text.matchAll(/\b(?:LSK\/|P\.?\s?\d{2,3}\/|DEMO\/)[\w/]*\d[\w/]*/gi)) {
    const same = !!lsk && (norm(m[0]) === norm(lsk) || norm(m[0]).endsWith(norm(lsk)) || norm(lsk).endsWith(norm(m[0])));
    add({ rule: "lsk", level: same ? "ok" : "block", text: m[0], index: m.index!, sources: [], message: same ? "This advocate's LSK number." : lsk ? `The file has ${lsk}.` : "The file has no LSK number for this advocate." });
  }

  // People
  const known = new Set(
    [file.pack.advocate_details?.name, file.pack.advocate_details?.firm, file.pack.complainant_details?.name, ...file.staff, ...ledger.map((f) => f.text)].flatMap((x) => nameTokens(x)),
  );
  for (const p of people(text)) {
    const strange = nameTokens(p.value).filter((w) => w.length > 2 && !known.has(w));
    add(
      strange.length
        ? { rule: "name", level: "review", text: p.raw, index: p.index, sources: [], message: `${p.raw} is not named anywhere on the file.` }
        : { rule: "name", level: "ok", text: p.raw, index: p.index, sources: src(ledger.filter((f) => nameTokens(p.value).every((w) => nameTokens(f.text).includes(w)))), message: "Named on the file." },
    );
  }

  // An allegation retold as fact, even with no amount or date in it: most of the sentence's words
  // are the words of something only the complainant says, and nothing marks it as their word.
  const onlyComplainant = ledger.filter((f) => f.who === "complainant" && f.kind !== "outcome").map((f) => ({ f, w: new Set(contentWords(f.text)) }));
  const others = new Set(ledger.filter((f) => f.who !== "complainant").flatMap((f) => contentWords(f.text)));
  if (audience === "advocate")
    sents.forEach((s, i) => {
      if (voice[i] || /\?\s*$/.test(s.text)) return;
      if (findings.some((x) => x.rule === "attribution" && x.index >= s.index && x.index < s.index + s.text.length)) return;
      const words = new Set(contentWords(s.text));
      for (const { f, w } of onlyComplainant) {
        const shared = [...w].filter((x) => words.has(x));
        if (w.size < 3 || shared.length < 3 || shared.length / Math.min(w.size, words.size) < 0.6 || shared.every((x) => others.has(x))) continue;
        add({ rule: "attribution", level: "review", text: s.text, index: s.index, sources: src([f]), message: "This repeats something only the complainant says, as if it were fact. Write “The complainant states that …”" });
        break;
      }
    });

  // Findings, orders, law, contact details
  sents.forEach((s, i) => {
    const attributed = voice[i] === "complainant";
    const hard = findBannedPhrases(s.text)[0] ?? null;
    const soft = FINDING.map((re) => s.text.match(re)?.[0]).find(Boolean) ?? null;
    if (hard || (soft && !attributed)) {
      const t = (hard ?? soft)!;
      add({ rule: "finding", level: "block", text: t, index: s.index + Math.max(0, s.text.indexOf(t)), sources: [], message: "This reads as a decision that the advocate did wrong. The ACC has not decided anything yet." });
    }
    const ord = ORDER.map((re) => s.text.match(re)?.[0]).find(Boolean);
    // "We cannot promise ..." is the honest sentence, and a party's own words are not the ACC's promise.
    const promise = /\b(?:not|cannot|can't|never|hatuahidi|hatuwezi)\b/i.test(s.text) ? null : PROMISE.map((re, k) => (k < 2 || !voice[i] ? s.text.match(re)?.[0] : null)).find(Boolean);
    if (promise) add({ rule: "promise", level: "block", text: promise, index: s.index + s.text.indexOf(promise), sources: [], message: "This promises an outcome. The ACC has not decided anything yet." });
    if (ord) add({ rule: "order", level: "review", text: ord, index: s.index + s.text.indexOf(ord), sources: [], message: "This orders something or warns of a penalty. A supervisor should agree first." });
  });
  const law = new Set(ctx.lawOnFile ?? []);
  for (const r of legalRefs(text)) {
    const ok = law.has(r.number);
    add({ rule: "law", level: ok ? "ok" : "review", text: r.match, index: r.index, sources: [], message: ok ? "Supported by a source on this complaint's triage." : "No source on this complaint supports this reference to the law." });
  }
  if (audience === "advocate") {
    const mine = contacts([file.pack.complainant_details?.phone, file.pack.complainant_details?.email].filter(Boolean).join(" ")).map((c) => c.value);
    for (const c of contacts(text)) if (mine.includes(c.value)) add({ rule: "contact", level: "block", text: c.raw, index: c.index, sources: [], message: "This is the complainant's contact detail. Take it out." });
  }

  findings.sort((a, b) => a.index - b.index);
  const verdict: Level = findings.some((f) => f.level === "block") ? "block" : findings.some((f) => f.level === "review") ? "review" : "ok";
  return { verdict, findings };
}
