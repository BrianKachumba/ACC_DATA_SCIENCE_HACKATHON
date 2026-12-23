import { describe, expect, it } from "vitest";
import { hashReplyToken, linkState, looksLikeReplyToken, newReplyToken, replyDates } from "@/lib/reply/token";

describe("advocate reply links", () => {
  it("makes long random tokens and stores only a hash", () => {
    const a = newReplyToken();
    const b = newReplyToken();
    expect(a).not.toBe(b);
    expect(looksLikeReplyToken(a)).toBe(true);
    expect(hashReplyToken(a)).toMatch(/^[0-9a-f]{64}$/);
    expect(hashReplyToken(a)).not.toContain(a);
  });
  it("rejects anything that is not a token", () => {
    for (const t of ["", "abc", "../etc/passwd", "x".repeat(44), "a b".padEnd(43, "c")]) expect(looksLikeReplyToken(t)).toBe(false);
  });
  it("counts the respond-by date in Nairobi days", () => {
    // 22:30 UTC on 31 Dec is already 1 Jan in Nairobi.
    const d = replyDates(new Date("2026-12-31T22:30:00Z"), { respondWithinDays: 14, linkValidDays: 30 });
    expect(d.respondBy).toBe("2027-01-15");
    expect(d.expiresAt).toBe("2027-01-30T22:30:00.000Z");
  });
  it("knows when a link no longer works", () => {
    const now = new Date("2027-01-10T00:00:00Z");
    expect(linkState({ expires_at: "2027-01-20T00:00:00Z", revoked_at: null }, false, now)).toBe("active");
    expect(linkState({ expires_at: "2027-01-05T00:00:00Z", revoked_at: null }, false, now)).toBe("expired");
    expect(linkState({ expires_at: "2027-01-20T00:00:00Z", revoked_at: "2027-01-08T00:00:00Z" }, false, now)).toBe("revoked");
    expect(linkState({ expires_at: "2027-01-20T00:00:00Z", revoked_at: null }, true, now)).toBe("answered");
  });
});
