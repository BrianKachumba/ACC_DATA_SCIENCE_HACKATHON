import { describe, expect, it } from "vitest";
import { languageLine } from "@/lib/ai/prompts";
import { translate } from "@/lib/i18n";
import acc from "@/config/acc.json";

describe("Kiswahili gaps found in live testing", () => {
  it("tells the model the Kiswahili name of the ACC", () => {
    expect(languageLine("sw")).toContain("Tume ya Malalamiko dhidi ya Mawakili (ACC)");
    expect(languageLine("en")).not.toContain("Tume");
  });

  it("translates the confidence level", () => {
    expect(translate("sw", "ai.confidence.low")).not.toBe("low");
    expect(translate("en", "ai.confidence.high")).toBe("high");
  });

  it("has Kiswahili AI error messages", () => {
    for (const k of ["error.chat", "error.analyze", "error.draft"] as const) {
      expect(translate("sw", k)).not.toBe(translate("en", k));
    }
  });

  it("gives every emergency contact a Kiswahili label", () => {
    for (const c of acc.emergencyContacts) {
      expect(c.label_sw, c.label).toBeTruthy();
      expect(c.number_sw, c.label).toBeTruthy();
    }
  });
});
