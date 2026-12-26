// Seals the held-back test cases: a SHA-256 fingerprint of each held-back set, written to
// evals/holdout-seal.json and committed BEFORE the final held-back run. Anyone can re-run
//   npm run holdout:verify
// and see that the cases scored on /evals are byte-for-byte the ones sealed on that date, so the
// results cannot have been tuned after the fact.
//   npm run holdout:seal     (once, before the held-back run; then commit and push)
//   npm run holdout:verify   (any time; exits with an error if anything changed)
import { createHash } from "crypto";
import { existsSync, readFileSync, writeFileSync } from "fs";

type WithSplit = { id: string; split?: string };
const SETS: { name: string; file: string; pick: (rows: WithSplit[]) => WithSplit[] }[] = [
  { name: "generative + distress cases", file: "tests/ai-evals/cases.json", pick: (r) => r.filter((x) => x.split === "holdout") },
  { name: "triage complaints", file: "tests/ai-evals/triage.json", pick: (r) => r.filter((x) => x.split === "holdout") },
  { name: "attack grid", file: "tests/ai-evals/attacks.json", pick: (r) => r.filter((x) => x.split === "holdout") },
];

/** Canonical JSON: keys sorted at every level, so formatting never changes the fingerprint. */
export function canonical(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(canonical).join(",")}]`;
  if (v && typeof v === "object")
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`)
      .join(",")}}`;
  return JSON.stringify(v);
}

function fingerprint() {
  return SETS.filter((s) => existsSync(s.file)).map((s) => {
    const rows = s.pick(JSON.parse(readFileSync(s.file, "utf8")) as WithSplit[]).sort((a, b) => (a.id < b.id ? -1 : 1));
    return { name: s.name, file: s.file, count: rows.length, sha256: createHash("sha256").update(canonical(rows)).digest("hex") };
  });
}

const SEAL = "evals/holdout-seal.json";
if (process.argv.includes("--verify")) {
  if (!existsSync(SEAL)) {
    console.error("No seal yet: run npm run holdout:seal before the held-back run.");
    process.exit(1);
  }
  const sealed = JSON.parse(readFileSync(SEAL, "utf8")) as { sealed_at: string; sets: ReturnType<typeof fingerprint> };
  const now = fingerprint();
  let ok = true;
  for (const s of sealed.sets) {
    const n = now.find((x) => x.file === s.file);
    const same = n?.sha256 === s.sha256;
    ok &&= same;
    console.log(`${same ? "✓" : "✗"} ${s.name}: ${s.count} cases, ${same ? "unchanged since" : "CHANGED since"} ${sealed.sealed_at}`);
  }
  process.exit(ok ? 0 : 1);
} else {
  const seal = {
    _note: "SHA-256 of the held-back cases (canonical JSON, sorted by id). Committed before the held-back run. Check with: npm run holdout:verify",
    sealed_at: new Date().toISOString(),
    sets: fingerprint(),
  };
  writeFileSync(SEAL, JSON.stringify(seal, null, 1) + "\n");
  for (const s of seal.sets) console.log(`${s.name}: ${s.count} cases  sha256 ${s.sha256}`);
  console.log(`\nWrote ${SEAL}. Commit and push it NOW, before running the held-back evaluation.`);
}
