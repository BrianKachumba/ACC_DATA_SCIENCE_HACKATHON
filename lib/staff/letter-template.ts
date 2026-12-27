// The letter built from the file by code: every allegation is written as the complainant's word.
// Pure and unit tested: it must always pass the letter checker.
import type { CaseFile, Fact } from "./ledger";
import { matchReply } from "./brief";

export type LetterPurpose = "first" | "reminder" | "clarify";
const long = (iso: string, lang: "en" | "sw") => {
  const [y, m, d] = iso.split("-").map(Number);
  const M = lang === "sw" ? "Januari Februari Machi Aprili Mei Juni Julai Agosti Septemba Oktoba Novemba Desemba" : "January February March April May June July August September October November December";
  return `${d ? `${d} ` : ""}${M.split(" ")[m - 1]} ${y}`;
};
/** "The complainant states that he paid …" becomes "he paid …" under a lead-in that says whose word it is. */
const bare = (t: string) => t.replace(/^the complainant (?:also )?(?:states|says|reports|alleges) that\s+/i, "").replace(/[.\s]+$/, "");

export function templateLetter(file: Pick<CaseFile, "reference" | "received">, ledger: Fact[], o: { purpose: LetterPurpose; lang: "en" | "sw"; replyBy: string }): string {
  const claims = ledger.filter((f) => f.who === "complainant" && f.kind === "claim" && !f.also && !/^The advocate is reported/.test(f.text)).slice(0, 8);
  const reply = ledger.filter((f) => f.who === "advocate");
  const by = long(o.replyBy, o.lang);
  const item = (f: Fact) => `- ${bare(f.text)}${f.date && !f.text.includes(f.date.slice(0, 4)) ? ` (${long(f.date, o.lang)})` : ""}`;
  const sw = o.lang === "sw";
  const lead = sw ? "Mlalamikaji anaeleza yafuatayo:" : "The complainant states the following:";
  const got = file.received ? (sw ? ` tarehe ${long(file.received, o.lang)}` : ` on ${long(file.received, o.lang)}`) : "";
  const none = sw ? "Tume haijafanya uamuzi wowote." : "The Commission has not made any decision.";
  const list = (xs: Fact[]) => (xs.length ? `${lead}\n${xs.map(item).join("\n")}` : "");
  if (o.purpose === "reminder")
    return [
      sw ? `Tulikuandikia kuhusu malalamiko ${file.reference}, ambayo Tume ilipokea${got}. Bado hatujapata jibu lako.` : `We wrote to you about complaint ${file.reference}, which the Commission received${got}. We have not yet had your reply.`,
      `${none} ${sw ? "Tungependa kusikia upande wako kwanza." : "We would like to hear your side first."}`,
      sw ? `Tafadhali jibu kabla ya ${by}.` : `Please reply by ${by}.`,
    ].join("\n\n");
  if (o.purpose === "clarify" && reply.length) {
    const m = matchReply(claims.map((c) => c.text), reply.map((r) => r.text));
    const open = claims.filter((_, i) => m[i].stance !== "agreed").slice(0, 6);
    return [
      sw ? `Asante kwa jibu lako kuhusu malalamiko ${file.reference}. ${none}` : `Thank you for your reply on complaint ${file.reference}. ${none}`,
      open.length ? (sw ? "Tunaomba maelezo zaidi kuhusu mambo haya." : "We would be grateful for more detail on these points.") : "",
      list(open),
      sw ? `Tafadhali tuma maelezo yako na nakala za hati zinazohusika kabla ya ${by}.` : `Please send your answer, with copies of any documents that bear on these points, by ${by}.`,
    ].filter(Boolean).join("\n\n");
  }
  return [
    sw ? `Tume ilipokea malalamiko ${file.reference}${got} kuhusu jinsi ulivyoshughulikia suala la mteja. ${none}` : `The Commission received complaint ${file.reference}${got} about your handling of a client's matter. ${none}`,
    list(claims),
    sw ? "Tungependa kusikia upande wako. Tafadhali tuambie kama unakubaliana na maelezo haya, na utume nakala za hati zozote zinazosaidia." : "We would like to hear your side. Please tell us whether you agree with this account, and send copies of any documents that help to explain it.",
    sw ? `Tafadhali jibu kabla ya ${by}.` : `Please reply by ${by}.`,
  ].filter(Boolean).join("\n\n");
}
