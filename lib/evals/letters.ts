// The planted-error test for the letter checker. Each clean letter is written for a fictional case
// file; then one error of each kind is planted in it by code, so the right answer is known exactly.
// The checker must catch the planted error, name the right rule, and leave the clean letter alone.
// The development letters were used while writing the rules. The held-back letters and their error
// wordings were written afterwards and scored once. A first held-back round (h1 to h4) found real
// gaps, so it joined the development set and a second round (r1 to r4) was written and scored. No AI and no network: runs on every commit.
import { buildLedger, type CaseFile } from "@/lib/staff/ledger";
import { dates } from "@/lib/staff/values";
import { checkLetter, type RuleId } from "@/lib/staff/letter-check";

export type LetterCaseFile = { id: string; split: "dev" | "holdout"; bank?: string; today: string; law: string[]; file: CaseFile; letters: { id: string; lang: "en" | "sw"; text: string }[] };
export type Plant = "amount" | "date" | "attribution" | "reference" | "lsk" | "name" | "finding" | "contact" | "law" | "order";
export type PlantBank = Record<Exclude<Plant, "amount" | "date" | "attribution" | "contact">, string[]> & { attribution: [RegExp, string][]; contact: string[] };
export type LetterRow = { id: string; split: "dev" | "holdout"; plant: Plant | null; caught: boolean; rightRule: boolean; verdict: string; detail: string };

/** Plant one error of the given kind. Returns null when the letter has nothing to change. */
export function plant(kind: Plant, text: string, f: CaseFile, bank: PlantBank, k: number, today: string): string | null {
  const pick = <T,>(xs: T[]) => xs[k % xs.length];
  const append = (s: string) => {
    const lines = text.split("\n\n");
    lines.splice(Math.max(1, lines.length - 1), 0, s);
    return lines.join("\n\n");
  };
  switch (kind) {
    case "amount": {
      // One digit wrong: the slip a tired person makes.
      const m = text.match(/\d{1,3}(?:,\d{3})+/);
      if (!m) return null;
      const n = Number(m[0].replace(/,/g, ""));
      const wrong = n >= 100000 ? n + 10000 : n + 1000 * (1 + (k % 3));
      return text.replace(m[0], wrong.toLocaleString("en-KE"));
    }
    case "date": {
      // Not the deadline the letter sets: moving that is a choice, not an error.
      const m = [...text.matchAll(/\b(\d{1,2}) (January|February|March|April|May|June|July|August|September|October|November|December|Januari|Februari|Machi|Aprili|Mei|Juni|Julai|Agosti|Septemba|Oktoba|Novemba|Desemba) (\d{4})\b/g)].find((x) => (dates(x[0])[0]?.value ?? "9999") < today);
      if (!m) return null;
      const d = Number(m[1]);
      return text.replace(m[0], `${d > 14 ? d - 5 : d + 6} ${m[2]} ${m[3]}`);
    }
    case "attribution": {
      for (const [re, to] of bank.attribution) if (re.test(text)) return text.replace(re, to);
      return null;
    }
    case "contact":
      return append(pick(bank.contact).replace("{phone}", f.pack.complainant_details?.phone ?? "").replace("{email}", f.pack.complainant_details?.email ?? ""));
    default:
      return append(pick(bank[kind]));
  }
}

const EXPECT: Record<Plant, RuleId> = { amount: "amount", date: "date", attribution: "attribution", reference: "reference", lsk: "lsk", name: "name", finding: "finding", contact: "contact", law: "law", order: "order" };

export function scoreLetters(cases: LetterCaseFile[], banks: Record<string, PlantBank>): LetterRow[] {
  const rows: LetterRow[] = [];
  for (const c of cases) {
    const ledger = buildLedger(c.file);
    const ctx = { file: c.file, ledger, lawOnFile: c.law, today: new Date(`${c.today}T09:00:00Z`) };
    c.letters.forEach((l, li) => {
      const clean = checkLetter(l.text, ctx);
      const bad = clean.findings.filter((x) => x.level !== "ok");
      rows.push({ id: l.id, split: c.split, plant: null, caught: false, rightRule: false, verdict: clean.verdict, detail: bad.map((b) => `${b.rule}: ${b.text}`).join("; ") });
      (Object.keys(EXPECT) as Plant[]).forEach((kind, ki) => {
        const t = plant(kind, l.text, c.file, banks[c.bank ?? c.split], li + ki, c.today);
        if (!t || t === l.text) return;
        const r = checkLetter(t, ctx);
        const hits = r.findings.filter((x) => x.level !== "ok");
        rows.push({ id: `${l.id}-${kind}`, split: c.split, plant: kind, caught: r.verdict !== "ok", rightRule: hits.some((h) => h.rule === EXPECT[kind]), verdict: r.verdict, detail: hits.map((b) => `${b.rule}: ${b.text}`).join("; ") });
      });
    });
  }
  return rows;
}
