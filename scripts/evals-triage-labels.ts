// The team's check of the triage test set: a person reads each complaint and picks its ACC
// category WITHOUT seeing the label the test set was written with. The two are compared
// (agreement and Cohen's kappa) and, where they differ, the person's category becomes the gold
// label for every later run.
//
//   npm run evals:triage-labels -- export    writes evals/labels/triage-labels.csv (shuffled, no labels shown)
//   (fill human_category with the category name or its number 1 to 8, and labelled_by with your name)
//   npm run evals:triage-labels -- import    writes evals/labels/triage-agreement.json and triage-gold.json
//
// Then run npm run evals:offline (or the full run) to show the result on /evals. A row left
// blank keeps the original label. Use the notes column for complaints that fit two categories.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { createHash } from "crypto";
import { COMPLAINT_CATEGORIES } from "../lib/config/acc";
import { cohensKappa } from "../lib/evals/stats";
import { parseCsv, toCsv } from "../lib/evals/csv";
import { readCategory as readCat, type TriageCase } from "../lib/evals/triage";


const SHEET = "evals/labels/triage-labels.csv";
const COLUMNS = ["case_id", "language", "complaint", "human_category", "labelled_by", "notes"];
const CATS = [...COMPLAINT_CATEGORIES];
const mode = process.argv[2];
const order = (id: string) => createHash("sha256").update(`triage:${id}`).digest("hex");
const readCategory = (v: string) => readCat(v, CATS);
const cases = JSON.parse(readFileSync("tests/ai-evals/triage.json", "utf8")) as TriageCase[];

function legend() {
  return CATS.map((c, i) => `  ${i + 1} = ${c}`).join("\n");
}

function exportSheet() {
  mkdirSync("evals/labels", { recursive: true });
  if (existsSync(SHEET) && !process.argv.includes("--overwrite")) {
    console.log(`${SHEET} exists. Add --overwrite to replace it (labels in it would be lost).`);
    return;
  }
  const sorted = [...cases].sort((a, b) => order(a.id).localeCompare(order(b.id)));
  const rows = sorted.map((c) => ({ case_id: c.id.replace(/^tri-[a-z]+-/, `t${order(c.id).slice(0, 4)}-`), language: c.lang, complaint: c.text, human_category: "", labelled_by: "", notes: "" }));
  // The case id shows the category (tri-fees-03), so the sheet uses a neutral id; keep the map.
  const idMap = Object.fromEntries(rows.map((r, i) => [r.case_id, sorted[i].id]));
  writeFileSync(SHEET, toCsv(rows, COLUMNS));
  writeFileSync("evals/labels/triage-labels-ids.json", JSON.stringify(idMap, null, 1) + "\n");
  console.log(`Wrote ${rows.length} complaints to ${SHEET}. In human_category put the category name or its number:\n${legend()}`);
}

function importSheet() {
  const idMap = JSON.parse(readFileSync("evals/labels/triage-labels-ids.json", "utf8")) as Record<string, string>;
  const rows = parseCsv(readFileSync(SHEET, "utf8"));
  const bad = rows.filter((r) => r.human_category?.trim() && !readCategory(r.human_category));
  if (bad.length) console.log(`! ${bad.length} row(s) have a category that is not on the list and were skipped: ${bad.map((r) => r.case_id).join(", ")}`);
  const labelled = rows.filter((r) => readCategory(r.human_category ?? "") && idMap[r.case_id]);
  if (!labelled.length) {
    console.log(`No labelled rows in ${SHEET} yet. Categories:\n${legend()}`);
    return;
  }
  const byId = new Map(cases.map((c) => [c.id, c]));
  const pairs = labelled.map((r) => [readCategory(r.human_category)!, byId.get(idMap[r.case_id])!.gold.category] as [string, string]);
  const k = cohensKappa(pairs)!;
  const labels = Object.fromEntries(labelled.map((r) => [idMap[r.case_id], readCategory(r.human_category)!]));
  const changed = pairs.filter(([a, b]) => a !== b).length;
  const who = [...new Set(labelled.map((r) => r.labelled_by?.trim()).filter(Boolean))].join(", ") || null;
  writeFileSync("evals/labels/triage-gold.json", JSON.stringify({ labelled_by: who, labels }, null, 1) + "\n");
  writeFileSync("evals/labels/triage-agreement.json", JSON.stringify({ n: k.n, agreement: k.agreement, kappa: k.kappa, labelled_by: who, changed }, null, 1) + "\n");
  console.log(`Your categories vs the test set's on ${k.n} complaints: agreement ${(k.agreement * 100).toFixed(0)}%, kappa ${k.kappa.toFixed(2)}. ${changed} label(s) changed to yours.`);
  console.log("Run npm run evals:offline (or the full run) to show it on /evals.");
}

if (mode === "export") exportSheet();
else if (mode === "import") importSheet();
else console.log("Usage: npm run evals:triage-labels -- export | import");
