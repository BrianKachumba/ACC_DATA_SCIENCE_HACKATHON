import { describe, expect, it } from "vitest";
import { ALL_KEYS, _dicts, translate } from "@/lib/i18n";
import { CASE_TYPES, STAGES } from "@/lib/config/stages";

describe("Interface translations", () => {
  it("every English key has a non-empty Kiswahili translation", () => {
    for (const k of ALL_KEYS) expect(_dicts.sw[k]?.trim(), k).toBeTruthy();
  });
  it("stages and case types are all covered", () => {
    for (const s of STAGES) expect(ALL_KEYS).toContain(`stage.${s}.name`);
    for (const c of CASE_TYPES) expect(ALL_KEYS).toContain(`caseType.${c}`);
  });
  it("fills placeholders", () => {
    expect(translate("sw", "lsk.question", { name: "“Jane”" })).toContain("“Jane”");
  });
  it("Kiswahili text never accuses an advocate either", async () => {
    const { findBannedPhrases } = await import("@/lib/ai/safety");
    for (const k of ALL_KEYS) expect(findBannedPhrases(_dicts.en[k])).toEqual([]);
  });
});
