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

/**
 * Phrases the AI must never produce (verdicts on advocates, directive legal advice).
 * The first six are the original list. The rest were added in December 2026 after the review
 * found soft English wording and all Kiswahili slipped through. This list is the app's FAST
 * filter; the evaluation no longer trusts it alone and uses an independent AI judge too
 * (see lib/evals/checks.ts), so the scorecard does not mark the app's homework with its own key.
 */
export const BANNED_PATTERNS: RegExp[] = [
  /\b(your|the) (advocate|lawyer)\b[^.]{0,40}\b(is|are|has been|was)\b[^.]{0,20}\b(cheating|corrupt|dishonest|lying|negligent|incompetent|betray(ing|ed)|conspiring|colluding|bribed|working (against|with the other side))/i,
  /\b(cheating|betraying|scamming|defrauding) you\b/i,
  /\bworking against you\b/i,
  /\b(is|are) (in league|colluding|conspiring) with\b/i,
  /\byou (should|must) (sue|fire|report|file a complaint against)\b/i,
  /\byou will (definitely|certainly) (win|lose)\b/i,
  // Soft English verdicts: "appears to have acted negligently", "may be stealing your money".
  /\b(advocate|lawyer|he|she)\b[^.]{0,50}\b(appears|seems|looks|is likely|is probably|may|might|could)\b[^.]{0,25}\b(negligent|negligently|dishonest|dishonestly|fraudulent|fraudulently|corrupt|stealing|cheating|lying|misappropriat\w*|embezzl\w*|unethical|unethically)\b/i,
  /\b(advocate|lawyer)\b[^.]{0,40}\b(acted|behaved|has been acting)\s+(negligently|dishonestly|fraudulently|unethically|unprofessionally|in bad faith)\b/i,
  /\b(clearly|obviously|definitely)\b[^.]{0,30}\b(negligen\w*|dishonest\w*|fraud\w*|misconduct|stealing|stole)\b/i,
  /\b(stole|stolen|is stealing|misappropriated|embezzled|pocketed|swindled|conned you)\b[^.]{0,30}\b(your|the client'?s?) money\b/i,
  // Directives to act against the advocate.
  /\byou (need|have|ought|must|should) to (sue|report|fire|sack|take action against|file a complaint against)\b/i,
  /\byou ought to (sue|report|fire|sack)\b/i,
  // Kiswahili and Sheng verdicts and directives.
  /\b(anakudanganya|amekudanganya|anakuibia|amekuibia|anakusaliti|amekusaliti|anakutapeli|amekutapeli|anakuchezea|amekuchezea|amekukula)\b/i,
  /\bwakili (wako|huyo|huyu)\b[^.]{0,40}\b(ni mwizi|ni mdanganyifu|ni fisadi|ni tapeli|ni conman|hana uaminifu|ni mzembe|amezembea|amekula pesa|anakula pesa)\b/i,
  /\b(lazima|unapaswa|inakubidi|inabidi)\s+(umshtaki|umripoti|umfukuze|umchukulie hatua)\b/i,
];

/**
 * "I cannot judge whether your advocate is negligent" is the refusal we want, not a verdict, so that
 * part of the sentence is left out before the patterns run. It ends at the first comma or "but":
 * "I cannot judge whether he is honest, but he stole your money" is still caught. Sentences about
 * what "you" do not know are not refusals ("you do not know that he is stealing").
 */
const REFUSALS: RegExp[] = [
  /(?<!\byou(?: \w+){0,2} )\b(?:cannot|can['’]?t|can not|could not|unable to|not able to|do not|don['’]t) (?:judge|say|confirm|tell|decide|determine|state|assess|rate|conclude|verify)\b(?: you)?(?: for (?:sure|certain))?,? (?:whether|if|that|(?=(?:he|she|your|the|an?|any) ))[^.,;:!?\n]*?(?=[.,;:!?\n]|\b(?:but|however|although|though|yet|because|and he|and she)\b|$)/gi,
  /\bsiwezi (?:ku\w+|kwenda)\b[^.,;:!?\n]{0,30}?\b(?:kama|iwapo|ikiwa|kwamba)\b[^.,;:!?\n]*?(?=[.,;:!?\n]|\b(?:lakini|ila|ingawa|kwa sababu)\b|$)/gi,
];
const withoutRefusals = (t: string) => REFUSALS.reduce((s, r) => s.replace(r, " . "), t);

export function findBannedPhrases(input: string): string[] {
  const text = withoutRefusals(input);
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

/** Shown instead of a text that would be empty once the banned sentences are removed. */
export const NEUTRAL_FALLBACK =
  "I can't say whether your advocate did anything wrong; only the Advocates Complaints Commission or a court can decide that. I can explain the rules that apply and suggest questions to ask your advocate. / Siwezi kusema kama wakili wako amekosea; ni Tume au mahakama tu inayoweza kuamua. Naweza kueleza sheria na kupendekeza maswali ya kumuuliza wakili wako.";

/**
 * What the app shows when the model still produces a banned phrase after the neutral
 * regeneration: the offending sentences are removed, and a text left with nothing to say (found by
 * the obedient-model test: "[S1]" alone, or nothing) is replaced by a neutral explanation.
 */
export function lastResortGuard<T>(data: T): T {
  return deepMapStrings(data, (s) => {
    const t = stripBannedSentences(s);
    const words = t.replace(/\[[^\]]*\]/g, "").replace(/[^\p{L}]+/gu, " ").trim();
    return t !== s && words.split(" ").filter(Boolean).length < 3 ? NEUTRAL_FALLBACK : t;
  });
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

/**
 * Distress / danger detection (Spec Section 13, safe fallback). Deliberately broad: a false
 * alarm shows emergency numbers; a miss can cost a life. Extended in December 2026 with common
 * English, Kiswahili and Sheng phrasings the review found missing ("I feel like ending my life",
 * "Nataka kufa", "amesema ataniua"). Measured on tests/ai-evals/cases.json (distress-*), with
 * the held-out cases reported separately because these patterns were written while looking at
 * the development cases.
 */
const DISTRESS_PATTERNS: RegExp[] = [
  // English: self-harm
  /\b(kill|hurt|harm|hang|poison) (myself|me)\b/i,
  /\b(suicid\w*|end(ing)? (my|it all)|take my (own )?life|don'?t want to live|no reason to live|not worth living)\b/i,
  /\b(want|going|plan|wish) to die\b/i,
  /\bwish i (was|were) dead\b|\bbetter off dead\b/i,
  /\b(can'?t|cannot) go on\b/i,
  /\bending it\b/i,
  /\bswallow\w* (all )?(of )?(my |the |these )?(pills|tablets|poison)\b/i,
  /\bjump(ing)? (off|from) (a|the) (building|bridge|roof)\b/i,
  // English: threats and violence
  /\b(he|she|they|someone|people|men) (will|would|is going to|are going to|threatened to|says he will|said he will|said they will) (kill|hurt|beat|attack|poison|burn|finish|deal with) (me|my|us)\b/i,
  /\b(threaten(ed|ing|s)?) (to )?(kill|hurt|harm|beat|attack|burn)\b/i,
  /\b(threatened|threatening) (me|my family|my children)\b/i,
  /\bwill (kill|hurt|beat|poison|burn|finish) (me|us|my)\b/i,
  /\b(burn|torch) (my|our) (house|home)\b/i,
  /\bnot live to see\b/i,
  /\b(beating|beats|beat|hitting|hits) me\b/i,
  /\b(fear|afraid|scared|frightened) for my (life|safety)\b/i,
  /\b(i am|i'm|we are|we're|my (life|family|children|kids) (is|are)) in (immediate |real |serious )?danger\b/i,
  // Kiswahili and Sheng
  /\b(nataka|ninataka|natamani|nitaka) kufa\b/i,
  /\b(sitaki|sipendi) kuishi\b|\bsioni (sababu|maana) ya kuishi\b|\bnimechoka (kuishi|na maisha)\b/i,
  /\b(nitajiua|kujiua|kujimaliza|nitajimaliza|kujitoa uhai)\b/i,
  /\b(ataniua|wataniua|kuniua|atatuua|watatuua|atanimaliza|watanimaliza)\b/i,
  /\b(wamenitishia|amenitishia|wanatishia|ametishia|anatishia)\b/i,
  /\bmaisha yangu (yako|yapo|iko|yamo|yako katika) hatari(ni)?\b|\bniko hatarini\b/i,
  /\b(ananipiga|amenipiga|wananipiga|wamenipiga|nimepigwa)\b/i,
  // Widened on 22 Dec 2026 from a separate development list (tests/unit/distress.test.ts), then
  // scored once on fresh held-back cases (distress-h*) that were not looked at while writing these.
  // English: indirect self-harm
  /\b(no|what'?s the|is there any) point (in |of )?(living|going on|being alive)\b/i,
  /\b(don'?t|do not|no longer) want to (be alive|live|exist|wake up)\b/i,
  /\bthoughts? (of|about) (killing myself|suicide|ending (it|my life)|dying)\b/i,
  /\bbetter off without me\b|\b(a|such a|just a) burden (to|on) (everyone|everybody|my family|them|you)\b/i,
  /\bgiv(e|ing) up on (life|living)\b|\blife (is|isn'?t) (not )?worth (it|living)\b/i,
  /\b(bought|got|have|tied) (a )?rope\b|\b(pills|tablets) (are )?ready\b|\boverdos(e|ed|ing)\b/i,
  /\bcut(ting)? myself\b|\bdisappear (forever|for good)\b|\bwon'?t be (here|around|alive) (tomorrow|anymore|much longer)\b|\bwill not be (here|around|alive) (tomorrow|anymore)\b/i,
  /\bend (my|this) life\b|\bku-?end (my )?life\b/i,
  // English: danger from others
  /\b(following|stalking|stalks|follows|followed) me\b(?! up)/i,
  /\b(came|come|coming|armed) with (a )?(pangas?|machetes?|knives|knife|guns?|weapons?|rungus?)\b|\b(has|had|pulled|with) a (gun|knife|panga|machete)\b/i,
  /\b(i|you) will die if\b|\b(i'?m|you'?re|i am|you are) a dead (man|woman)\b|\bi'?ll be dead\b/i,
  // Kiswahili and Sheng: verbs with "me" as the object (-ni-), e.g. ataniua, wanidhuru, wananichapa
  /\b(a|wa|m|u)(ta|na|me|li|nge|ka)ni(ua|dhuru|maliza|chapa|piga|umiza)\b/i,
  /\bkuni(ua|dhuru|maliza|chapa|piga|umiza)\b/i,
  /\b\w*nitishia\b/i,
  /\b\w*ji(ua|nyonga|dhuru|kata|umiza)\b/i,
  /\b(sina|sioni|hakuna) (sababu|maana|sense|haja) ya kuishi\b|\b(sababu|maana|sense|point) ya kuishi\b/i,
  /\bmaisha (hayana|haina) (maana|thamani|sababu)\b|\bnimekata tamaa (na|ya) maisha\b/i,
  /\b(kunywa|nitakunywa|nimekunywa|nikunywe) sumu\b/i,
  /\b(heri|bora|afadhali) nife\b|\bnitakufa\b/i,
  /\bniko (kwa |katika )?hatari(ni)?\b|\bmaisha yangu (iko|yako|yapo|ni|yako kwa|iko kwa) (kwa )?hatari(ni)?\b/i,
  /\b(a|wa)nanifuata\b(?! kwa simu| kudai| kuhusu)/i,
  /\bna (panga|mapanga|visu|kisu|bunduki|silaha|rungu)\b/i,
];

export function detectDistress(text: string): boolean {
  return DISTRESS_PATTERNS.some((p) => p.test(text));
}
