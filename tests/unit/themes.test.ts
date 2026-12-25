import { describe, expect, it } from "vitest";
import { findThemes, silhouette, sphericalKMeans } from "@/lib/themes";

const mk = (id: string, text: string) => ({ id, reference_number: id, category: null, submitted_at: new Date().toISOString(), structured_json: { issues_raised: [text] } });

describe("emerging issues", () => {
  it("separates two obvious groups and names them by their own words", () => {
    const rows = [
      ...Array.from({ length: 6 }, (_, i) => mk(`m${i}`, `my advocate is holding the sale money for my land plot ${i} and refuses to release the money to me`)),
      ...Array.from({ length: 6 }, (_, i) => mk(`f${i}`, `the fee note is far above the agreed fees and overcharging on the bill ${i} for the divorce hearing`)),
    ];
    const r = findThemes(rows, new Date(), { minK: 2, maxK: 2 });
    expect(r.k).toBe(2);
    expect(r.themes.map((t) => t.size).sort()).toEqual([6, 6]);
    const all = r.themes.flatMap((t) => t.terms).join(" ");
    expect(all).toMatch(/money|sale|land/);
    expect(all).toMatch(/fee|overcharging|bill/);
    expect(r.silhouette!).toBeGreaterThan(0.1);
  });

  it("needs at least 8 complaints", () => {
    expect(findThemes([mk("a", "x".repeat(30))]).themes).toEqual([]);
  });

  it("is deterministic", () => {
    const X = [[1, 0], [0.9, 0.1], [0, 1], [0.1, 0.9]].map(([a, b]) => { const n = Math.hypot(a, b); return [a / n, b / n]; });
    const a = sphericalKMeans(X, 2).assign;
    expect(sphericalKMeans(X, 2).assign).toEqual(a);
    expect(a[0]).toBe(a[1]);
    expect(a[2]).toBe(a[3]);
    expect(silhouette(X, a)).toBeGreaterThan(0.5);
  });
});
