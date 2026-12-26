// Turns Stryker's full report (evals/mutation/mutation.json, not committed) into a small summary
// for the scorecard: per file, how many deliberate code changes ("mutants") the tests caught.
import { readFileSync, writeFileSync } from "fs";

type Mutant = { status: string };
const full = JSON.parse(readFileSync("evals/mutation/mutation.json", "utf8")) as { files: Record<string, { mutants: Mutant[] }> };
const caught = (s: string) => s === "Killed" || s === "Timeout";
const counted = (s: string) => s !== "CompileError" && s !== "RuntimeError" && s !== "Ignored";
const files = Object.entries(full.files)
  .map(([f, v]) => {
    const ms = v.mutants.filter((m) => counted(m.status));
    return { file: f.replace(/^.*?(lib\/)/, "$1"), mutants: ms.length, caught: ms.filter((m) => caught(m.status)).length };
  })
  .sort((a, b) => a.file.localeCompare(b.file));
const mutants = files.reduce((a, f) => a + f.mutants, 0);
const caughtAll = files.reduce((a, f) => a + f.caught, 0);
const out = { ran_at: new Date().toISOString(), mutants, caught: caughtAll, score: Math.round((caughtAll / mutants) * 1000) / 10, files };
writeFileSync("evals/mutation/summary.json", JSON.stringify(out, null, 2) + "\n");
console.log(`Mutation score ${out.score}% (${caughtAll}/${mutants}). Wrote evals/mutation/summary.json`);
