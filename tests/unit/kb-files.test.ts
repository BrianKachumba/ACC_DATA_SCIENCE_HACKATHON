import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "fs";
import { chunkBySection, parseKbFile, shortTitle } from "@/lib/kb/chunk";

const files = readdirSync("kb").filter((f) => f.endsWith(".md") && !f.startsWith("_") && f.toLowerCase() !== "readme.md");
const docs = files.map((f) => {
  const parsed = parseKbFile(readFileSync(`kb/${f}`, "utf8"));
  return { f, ...parsed, chunks: chunkBySection(parsed.meta.title, parsed.body) };
});
const allLabels = docs.flatMap((d) => d.chunks.map((c) => `${d.meta.title} ${c.section_label}`.toLowerCase()));

describe("Knowledge base files", () => {
  it.each(docs.map((d) => [d.f, d]))("%s: has source, date, licence and non-empty chunks", (_f, d) => {
    expect(d.meta.source_url).toMatch(/^https:\/\//);
    expect(d.meta.effective_date).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(d.meta.licence_note).toBeTruthy();
    expect(d.chunks.length).toBeGreaterThan(0);
    for (const c of d.chunks) {
      expect(c.content.trim().length, c.section_label).toBeGreaterThan(0);
      expect(c.content.length).toBeLessThanOrEqual(2200);
    }
  });

  it("text has no PDF ligature characters", () => {
    for (const d of docs) expect(d.body).not.toMatch(/[ﬀ-ﬄ]/);
  });

  it("the key ACC provisions are present", () => {
    for (const l of ["advocates act s.53 establishment of complaints commission", "advocates act s.60 complaints against advocates", "advocates act s.80 betrayal of trust", "advocates (accounts) rules r.4", "advocates (remuneration) order para. 7 interest may be charged"]) {
      expect(allLabels.some((x) => x.includes(l)), l).toBe(true);
    }
  });

  it("every label the retrieval evals expect exists in the knowledge base", () => {
    const cases = JSON.parse(readFileSync("tests/ai-evals/cases.json", "utf8")) as { kind: string; expect: { label_contains?: string } }[];
    for (const c of cases.filter((x) => x.kind === "retrieval")) {
      const wanted = String(c.expect.label_contains).toLowerCase().split("|");
      expect(wanted.some((w) => allLabels.some((l) => l.includes(w))), String(c.expect.label_contains)).toBe(true);
    }
  });

  it("short titles keep meaningful brackets and drop only the citation", () => {
    expect(shortTitle("Advocates Act (Cap. 16)")).toBe("Advocates Act");
    expect(shortTitle("Advocates (Remuneration) Order (L.N. 64 of 1962)")).toBe("Advocates (Remuneration) Order");
    expect(shortTitle("Advocates (Complaints Commission) (Structure and Procedure) Rules (L.N. 213 of 2003)")).toBe(
      "Advocates (Complaints Commission) (Structure and Procedure) Rules",
    );
  });
});
