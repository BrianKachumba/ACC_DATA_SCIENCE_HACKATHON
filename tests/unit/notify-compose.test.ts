import { describe, expect, it } from "vitest";
import { advocateEmail, advocateSms, complainantSms, smsSegments, SMS_MAX_CHARS } from "@/lib/notify/compose";

describe("staff messages by SMS and email", () => {
  it("counts SMS parts for plain and Unicode text", () => {
    expect(smsSegments("a".repeat(160))).toMatchObject({ encoding: "GSM-7", segments: 1 });
    expect(smsSegments("a".repeat(161)).segments).toBe(2);
    expect(smsSegments("Habari 👋").encoding).toBe("Unicode");
    expect(smsSegments("x".repeat(71) + "👋").segments).toBe(2);
  });

  it("puts the officer's words, the reference and where to reply in the complainant text", () => {
    const t = complainantSms("Please send the M-Pesa statement.", "ACC-2026-000123", { lang: "en", hasAccount: true, isRequest: true });
    expect(t).toContain("ACC-2026-000123");
    expect(t).toContain("Please send the M-Pesa statement.");
    expect(t).toMatch(/Reply in HakiLens\.$/);
    const sw = complainantSms("Tuma risiti.", "ACC-2026-000123", { lang: "sw", hasAccount: false, isRequest: false });
    expect(sw).toMatch(/ukitaja ACC-2026-000123\.$/);
  });

  it("never goes over three SMS parts, cutting long messages with three dots", () => {
    const long = "word ".repeat(400);
    const t = complainantSms(long, "ACC-2026-000123", { lang: "en", hasAccount: true, isRequest: false });
    expect([...t].length).toBeLessThanOrEqual(SMS_MAX_CHARS);
    expect(t).toContain("...");
    expect(smsSegments(t).segments).toBeLessThanOrEqual(3);
    const a = advocateSms(long, "ACC-2026-000123", "https://example.org/reply/abc");
    expect([...a].length).toBeLessThanOrEqual(SMS_MAX_CHARS);
    expect(a).toMatch(/Respond: https:\/\/example\.org\/reply\/abc$/);
  });

  it("writes an advocate email with the link, the respond-by date and the reference", () => {
    const m = advocateEmail({ body: "The Commission has received a complaint.", reference: "ACC-2026-000123", advocateName: "J. Mwangi", replyUrl: "https://x/reply/t", respondBy: "2027-01-20" });
    expect(m.subject).toContain("ACC-2026-000123");
    expect(m.text).toContain("Dear J. Mwangi,");
    expect(m.text).toContain("https://x/reply/t");
    expect(m.text).toContain("2027-01-20");
    expect(m.text).not.toMatch(/\n\n\n/);
  });
});
