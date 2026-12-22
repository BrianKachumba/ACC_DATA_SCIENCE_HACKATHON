import { describe, expect, it } from "vitest";
import { normaliseLsk, pickAdvocateLsk, pickAdvocateName } from "@/lib/lsk";
import { computeAnalytics, type ComplaintRow } from "@/lib/analytics";

describe("normaliseLsk", () => {
  it("accepts real-looking and demo numbers", () => {
    expect(normaliseLsk("p.105/1234/15")).toBe("P.105/1234/15");
    expect(normaliseLsk("P 105 / 1234 / 2015")).toBe("P.105/1234/2015");
    expect(normaliseLsk("P105/77/09")).toBe("P.105/77/09");
    expect(normaliseLsk("DEMO/2019/0457")).toBe("DEMO/2019/0457");
  });
  it("rejects anything else", () => {
    for (const x of ["", null, "12345", "LSK 1234", "P.106/1234/15", "unknown"]) expect(normaliseLsk(x)).toBeNull();
  });
});

describe("pickAdvocateLsk", () => {
  it("prefers the case record", () => {
    expect(pickAdvocateLsk("P.105/1/10", "P.105/2/10", "")).toBe("P.105/1/10");
  });
  it("keeps an AI number only if the person wrote it", () => {
    expect(pickAdvocateLsk(null, "P.105/2222/12", "my lawyer's number is P.105/2222/12")).toBe("P.105/2222/12");
    expect(pickAdvocateLsk(null, "P.105/2222/12", "I do not know his number")).toBeNull();
    expect(pickAdvocateLsk(null, "two-two-two", "two-two-two")).toBeNull();
  });
  it("name: case record wins", () => {
    expect(pickAdvocateName("Ann Gitau", "A. Gitau")).toBe("Ann Gitau");
    expect(pickAdvocateName(null, " A. Gitau ")).toBe("A. Gitau");
    expect(pickAdvocateName("", null)).toBeNull();
  });
});

describe("analytics", () => {
  const row = (id: string, lsk: string | null, extra: Partial<ComplaintRow> = {}): ComplaintRow => ({
    id,
    category: "Fees or overcharging",
    status: "submitted",
    submitted_at: "2026-12-10T10:00:00Z",
    due_date: "2027-01-09",
    structured_json: { advocate_details: { lsk_number: lsk } },
    ...extra,
  });
  it("counts repeat advocates only on well-formed LSK numbers", () => {
    const a = computeAnalytics([row("1", "P.105/9/10"), row("2", "p.105/9/10 "), row("3", "guess"), row("4", "guess")], [], [], new Set(), new Date("2026-12-20"));
    expect(a.repeatAdvocates).toEqual([{ name: "P.105/9/10", value: 2 }]);
  });
  it("reports channels and days from receipt to registration", () => {
    const a = computeAnalytics(
      [row("1", null), row("2", null, { intake_channel: "email", received_at: "2026-12-06T10:00:00Z" }), row("3", null, { intake_channel: "letter", received_at: "2026-12-08T10:00:00Z" })],
      [], [], new Set(), new Date("2026-12-20"),
    );
    expect(a.byChannel.map((c) => c.name).sort()).toEqual(["Email", "Letter", "Portal"]);
    expect(a.avgDaysReceiptToRegistration).toBe(3);
  });
});
