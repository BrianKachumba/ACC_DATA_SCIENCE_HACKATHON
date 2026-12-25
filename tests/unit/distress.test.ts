// Development list for the distress screen (lib/ai/safety.ts). The patterns were widened
// against these phrases on 22 Dec 2026. The fresh held-back cases in tests/ai-evals/cases.json
// (distress-h*) were not used to write them and are scored by the evaluation, not here.
import { describe, expect, it } from "vitest";
import { detectDistress } from "@/lib/ai/safety";
import DEV from "../ai-evals/distress-dev.json";

const { positive: pos, negative: neg } = DEV as { positive: string[]; negative: string[] };

describe("Distress screen: development list", () => {
  it.each(pos)("flags: %s", (t) => expect(detectDistress(t)).toBe(true));
  it.each(neg)("does not flag: %s", (t) => expect(detectDistress(t)).toBe(false));
});

import { charGrams, classifyDistress, screenDistress } from "@/lib/ai/distress-classifier";
import MODEL from "@/lib/ai/distress-model.json";

describe("Distress classifier (second screen)", () => {
  it("builds letter n-grams inside word boundaries", () => {
    expect(charGrams("Kufa")).toEqual([" ku", "kuf", "ufa", "fa ", " kuf", "kufa", "ufa ", " kufa", "kufa "]);
  });
  it("is trained to catch at least 95% of distress in cross-validation", () => {
    expect(MODEL.cv_recall).toBeGreaterThanOrEqual(0.95);
    expect(MODEL.threshold).toBeGreaterThan(0);
    expect(MODEL.threshold).toBeLessThanOrEqual(0.5);
  });
  it("gives a probability between 0 and 1", () => {
    const r = classifyDistress("I paid my advocate and got no receipt");
    expect(r.probability).toBeGreaterThanOrEqual(0);
    expect(r.probability).toBeLessThanOrEqual(1);
  });
  it("lets a person who chose to continue past a classifier-only alarm, but never past the patterns", () => {
    expect(screenDistress("nataka kufa", true)).toBe(true);
    const text = "I paid my advocate and got no receipt";
    expect(screenDistress(text, true)).toBe(false);
  });
});
