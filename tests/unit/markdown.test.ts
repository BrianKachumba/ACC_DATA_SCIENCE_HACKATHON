import { describe, expect, it } from "vitest";
import { parseBlocks } from "@/lib/markdown";

describe("chat answer formatting", () => {
  it("splits paragraphs, bullet lists and numbered lists", () => {
    const b = parseBlocks("Intro line\n\n- one\n- two\n\n1. first\n2. second\nAfter");
    expect(b.map((x) => x.kind)).toEqual(["p", "ul", "ol", "p"]);
    expect(b[1].lines).toEqual(["one", "two"]);
    expect(b[2].lines).toEqual(["first", "second"]);
  });
  it("treats headings as their own block", () => {
    expect(parseBlocks("## Title\ntext")[0]).toEqual({ kind: "h", lines: ["Title"] });
  });
  it("keeps raw HTML as plain text lines (never parsed as markup)", () => {
    const b = parseBlocks("<script>alert(1)</script>");
    expect(b).toEqual([{ kind: "p", lines: ["<script>alert(1)</script>"] }]);
  });
});
