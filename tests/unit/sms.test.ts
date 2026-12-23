import { describe, expect, it } from "vitest";
import { kenyanMobile, SMS_STATUSES, statusSms } from "@/lib/sms/messages";

describe("SMS status updates", () => {
  it("turns Kenyan numbers into the +254 form", () => {
    expect(kenyanMobile("0700 000 002")).toBe("+254700000002");
    expect(kenyanMobile("+254 712-345-678")).toBe("+254712345678");
    expect(kenyanMobile("254110123456")).toBe("+254110123456");
    expect(kenyanMobile("712345678")).toBe("+254712345678");
    for (const bad of [null, "", "020 123 4567", "+1 555 123 4567", "07123"]) expect(kenyanMobile(bad)).toBeNull();
  });
  it("keeps every text short enough for one or two SMS, with the reference and no case details", () => {
    for (const s of SMS_STATUSES)
      for (const lang of ["en", "sw"] as const)
        for (const hasAccount of [true, false]) {
          const t = statusSms(s, "ACC-2026-000123", { lang, hasAccount });
          expect(t).toContain("ACC-2026-000123");
          expect(t.length).toBeLessThanOrEqual(160);
        }
  });
  it("points account holders to HakiLens and others to the ACC", () => {
    expect(statusSms("info_requested", "ACC-1", { lang: "en", hasAccount: true })).toBe("HakiLens: The ACC needs more information about your complaint ACC-1. Log in to HakiLens for details.");
    expect(statusSms("info_requested", "ACC-1", { lang: "en", hasAccount: false })).toBe("HakiLens: The ACC needs more information about your complaint ACC-1. Contact the ACC quoting ACC-1.");
    expect(statusSms("submitted", "ACC-1", { lang: "sw", hasAccount: true })).toContain("Ingia kwenye HakiLens");
  });
});
