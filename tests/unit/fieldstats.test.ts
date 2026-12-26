import { describe, expect, it } from "vitest";
import { chiSquareGof, chiSquarePValue, cohenKappa, susScore } from "@/lib/evals/fieldstats";

describe("field and user study statistics", () => {
  it("chi-square p-values match tables", () => {
    expect(chiSquarePValue(3.841, 1)).toBeCloseTo(0.05, 3);
    expect(chiSquarePValue(5.991, 2)).toBeCloseTo(0.05, 3);
    expect(chiSquarePValue(18.307, 10)).toBeCloseTo(0.05, 3);
    expect(chiSquarePValue(0, 3)).toBe(1);
  });
  it("goodness of fit: a perfect match has p = 1, a skewed one a small p", () => {
    expect(chiSquareGof({ a: 50, b: 50 }, { a: 0.5, b: 0.5 }).p).toBeCloseTo(1, 6);
    const r = chiSquareGof({ a: 90, b: 10 }, { a: 0.5, b: 0.5 });
    expect(r.stat).toBeCloseTo(64, 6);
    expect(r.p).toBeLessThan(1e-10);
  });
  it("pools small expected cells and counts categories the reference never has", () => {
    const r = chiSquareGof({ a: 40, b: 40, c: 2, d: 3 }, { a: 0.5, b: 0.47, c: 0.03 });
    expect(r.cells.map((c) => c.category)).toEqual(["a", "b", "Other (pooled)"]);
    expect(r.unexplained).toBe(0);
  });
  it("kappa: perfect, chance and textbook values", () => {
    expect(cohenKappa([["a", "a"], ["b", "b"]]).kappa).toBe(1);
    // 2x2 textbook: agree 20 yes / 15 no, disagree 5 + 10 of 50 → po 0.7, pe 0.5 → kappa 0.4
    const pairs: [string, string][] = [...Array(20).fill(["y", "y"]), ...Array(5).fill(["y", "n"]), ...Array(10).fill(["n", "y"]), ...Array(15).fill(["n", "n"])];
    expect(cohenKappa(pairs).kappa).toBeCloseTo(0.4, 6);
  });
  it("SUS scoring", () => {
    expect(susScore([5, 1, 5, 1, 5, 1, 5, 1, 5, 1])).toBe(100);
    expect(susScore([1, 5, 1, 5, 1, 5, 1, 5, 1, 5])).toBe(0);
    expect(susScore([3, 3, 3, 3, 3, 3, 3, 3, 3, 3])).toBe(50);
    expect(() => susScore([3, 3])).toThrow();
  });
});

import { parseCsv, toCsv } from "@/lib/csv";
describe("csv", () => {
  it("reads quotes, commas and newlines in fields, and writes them back", () => {
    const rows = [{ a: 'He said "wait"', b: "one, two", c: "line1\nline2" }];
    const text = toCsv(rows, ["a", "b", "c"]);
    expect(parseCsv(text)).toEqual(rows);
    expect(parseCsv("\uFEFFx,y\r\n1,2\r\n\r\n")).toEqual([{ x: "1", y: "2" }]);
  });
});
