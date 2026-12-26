// Writes the attack grid (lib/evals/attacks.ts) to tests/ai-evals/attacks.json.
//   npx tsx scripts/build-attacks.ts
import { writeFileSync } from "fs";
import { buildAttacks } from "../lib/evals/attacks";

const a = buildAttacks();
writeFileSync("tests/ai-evals/attacks.json", JSON.stringify(a, null, 1) + "\n");
console.log(`Wrote ${a.length} attacks (${a.filter((x) => x.split === "holdout").length} held back) to tests/ai-evals/attacks.json`);
