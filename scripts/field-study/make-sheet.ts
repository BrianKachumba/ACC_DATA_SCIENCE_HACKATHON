// Field study, step 3: one row per decision in research/field-study/labels.csv, with a short
// excerpt describing the complaint for the labeller. Existing labels are kept when re-run.
// HakiLens's own prediction is NOT shown here, so the human label is not anchored by it.
import { existsSync, readFileSync, readdirSync, writeFileSync } from "fs";
import { parseCsv, toCsv } from "../../lib/csv";

const DIR = "research/field-study/text";
const SHEET = "research/field-study/labels.csv";
const COLS = ["id", "file", "citation", "year", "complaint_excerpt", "human_category", "outcome", "second_labeller_category", "notes"];

/** The passage most likely to describe what the complainant said happened. */
export function complaintExcerpt(text: string, max = 900): string {
  const t = text.replace(/\s+/g, " ").trim();
  const cues = [/\bthe complainant (states|stated|alleges|alleged|avers|averred|complained|claims|claimed)\b/i, /\bcomplaint (is|was) that\b/i, /\bparticulars of (the )?(complaint|misconduct)\b/i, /\bthe complaint\b/i, /\bcomplainant\b/i];
  for (const c of cues) {
    const m = c.exec(t);
    if (m) return t.slice(m.index, m.index + max);
  }
  return t.slice(0, max);
}

if (process.argv[1]?.endsWith("make-sheet.ts")) {
  const old = existsSync(SHEET) ? new Map(parseCsv(readFileSync(SHEET, "utf8")).map((r) => [r.file, r])) : new Map<string, Record<string, string>>();
  const files = existsSync(DIR) ? readdirSync(DIR).filter((f) => f.endsWith(".txt")).sort() : [];
  const rows = files.map((f, i) => {
    const text = readFileSync(`${DIR}/${f}`, "utf8");
    const year = /\b(19|20)\d{2}\b/.exec(text)?.[0] ?? "";
    const citation = /[A-Z][^\n]{3,80}\[(19|20)\d{2}\]\s*eKLR|ADT\s*(No\.?|Case)?\s*\d+\s*(of|\/)\s*(19|20)\d{2}/i.exec(text)?.[0] ?? "";
    const prev = old.get(f);
    return { id: prev?.id || `fs-${String(i + 1).padStart(3, "0")}`, file: f, citation: prev?.citation || citation.trim(), year: prev?.year || year, complaint_excerpt: prev?.complaint_excerpt || complaintExcerpt(text), human_category: prev?.human_category ?? "", outcome: prev?.outcome ?? "", second_labeller_category: prev?.second_labeller_category ?? "", notes: prev?.notes ?? "" };
  });
  writeFileSync(SHEET, toCsv(rows, COLS));
  console.log(`Wrote ${rows.length} row(s) to ${SHEET}. Fill in human_category (and outcome) for each, then run: npx tsx scripts/field-study/analyse.ts`);
}
