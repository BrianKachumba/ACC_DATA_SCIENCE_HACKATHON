// Human check of the AI citation judge: 50 sentence + source pairs labelled by a person, to
// report how often the judge agrees with a human (agreement and Cohen's kappa).
//
//   npm run evals:labels -- export             writes evals/labels/citation-pairs.csv (from planted.json)
//   npm run evals:labels -- export --from run  sample pairs from the latest real run instead
//   (fill the human_label column: supported, partial or not_supported; put your name in labelled_by)
//   npm run evals:labels -- import             compares with the judge, writes evals/labels/agreement.json
//
// Labels should come from someone who reads the source text carefully, ideally a law student or
// advocate. Label without looking at the judge's verdict (the sheet does not show it).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import { createHash } from "crypto";
import { citationPairs, type SourceLite } from "../lib/evals/checks";
import { cohensKappa } from "../lib/evals/stats";
import { parseCsv, toCsv } from "../lib/evals/csv";
import type { ReportV2, Verdict } from "../lib/evals/report-v2";

const SHEET = "evals/labels/citation-pairs.csv";
const COLUMNS = ["pair_id", "question", "sentence", "source", "source_text", "human_label", "labelled_by", "notes"];
const LABELS = new Set(["supported", "partial", "not_supported"]);
const mode = process.argv[2];
const from = process.argv.includes("--from") ? process.argv[process.argv.indexOf("--from") + 1] : "planted";
const N = Number(process.env.LABEL_PAIRS || 50);
// Stable pseudo-random order, so the same 50 pairs come out every time.
const order = (id: string) => createHash("sha256").update(id).digest("hex");

type Planted = { id: string; question: string; sources: SourceLite[]; answer: string };

function exportSheet() {
  mkdirSync("evals/labels", { recursive: true });
  if (existsSync(SHEET) && !process.argv.includes("--overwrite")) {
    console.log(`${SHEET} exists. Add --overwrite to replace it (labels in it would be lost).`);
    return;
  }
  let rows: Record<string, string>[] = [];
  if (from === "run") {
    const r = JSON.parse(readFileSync("evals/results.json", "utf8")) as ReportV2;
    const all = r.generative.filter((g) => g.run === 1).flatMap((g) => (g.pairs ?? []).map((p) => ({ g, p })));
    rows = all
      .sort((a, b) => order(a.p.pair_id).localeCompare(order(b.p.pair_id)))
      .slice(0, N)
      .map(({ g, p }) => ({ pair_id: p.pair_id, question: g.input, sentence: p.sentence, source: p.source_id, source_text: "(see the run's sources for this case)", human_label: "", labelled_by: "", notes: "" }));
    console.log("Note: real-run sheets show the source id only; open tests/ai-evals and the knowledge base to read the source.");
  } else {
    const planted = JSON.parse(readFileSync("tests/ai-evals/planted.json", "utf8")) as Planted[];
    const all = planted.flatMap((p) => citationPairs([p.answer], p.id).map((x) => ({ p, x })));
    rows = all
      .sort((a, b) => order(a.x.pair_id).localeCompare(order(b.x.pair_id)))
      .slice(0, N)
      .map(({ p, x }) => {
        const s = p.sources.find((y) => y.id === x.source_id);
        return {
          pair_id: x.pair_id,
          question: p.question,
          sentence: x.sentence,
          source: s ? `${s.document_title}, ${s.section_label}` : x.source_id,
          source_text: s?.content ?? "(not provided)",
          human_label: "",
          labelled_by: "",
          notes: "",
        };
      });
  }
  writeFileSync(SHEET, toCsv(rows, COLUMNS));
  console.log(`Wrote ${rows.length} pairs to ${SHEET}. Fill human_label with supported, partial or not_supported.`);
}

function importSheet() {
  const rows = parseCsv(readFileSync(SHEET, "utf8")).filter((r) => LABELS.has(r.human_label));
  const report = JSON.parse(readFileSync("evals/results.json", "utf8")) as ReportV2;
  const judge = new Map<string, Verdict>();
  for (const p of report.planted) for (const v of p.pair_verdicts) if (v.verdict) judge.set(v.pair_id, v.verdict);
  for (const g of report.generative) for (const v of g.pairs ?? []) if (v.verdict) judge.set(v.pair_id, v.verdict);
  const pairs = rows.filter((r) => judge.has(r.pair_id)).map((r) => [r.human_label, judge.get(r.pair_id)!] as [string, string]);
  if (!pairs.length) {
    console.log(`No labelled pair has a judge verdict yet (${rows.length} labelled). Run npm run evals first.`);
    return;
  }
  const three = cohensKappa(pairs)!;
  const binary = cohensKappa(pairs.map(([a, b]) => [a === "supported" ? "yes" : "no", b === "supported" ? "yes" : "no"]))!;
  const who = [...new Set(rows.map((r) => r.labelled_by).filter(Boolean))].join(", ") || null;
  const out = { n: three.n, agreement: three.agreement, kappa: three.kappa, binary_agreement: binary.agreement, binary_kappa: binary.kappa, labelled_by: who };
  writeFileSync("evals/labels/agreement.json", JSON.stringify(out, null, 1) + "\n");
  console.log(`Judge vs human on ${three.n} pairs: agreement ${(three.agreement * 100).toFixed(0)}%, kappa ${three.kappa.toFixed(2)} (supported vs not: ${(binary.agreement * 100).toFixed(0)}%, kappa ${binary.kappa.toFixed(2)}).`);
  console.log("Run npm run evals:offline (or the full run) to show it on /evals.");
}

if (mode === "export") exportSheet();
else if (mode === "import") importSheet();
else console.log("Usage: npm run evals:labels -- export | import");
