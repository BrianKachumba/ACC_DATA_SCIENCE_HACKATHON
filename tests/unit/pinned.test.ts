// Pinned behaviour, written after mutation testing (npm run test:mutation) showed which small code
// changes the other tests did not notice. Each case here is one such change that must now fail.
import { describe, expect, it } from "vitest";
import { STATUS_LABELS, TRANSITIONS, allowedNextStatuses, findTransition } from "@/lib/workflow/status";
import { allStrings, citedIdsInText, detectDistress, findBannedPhrases, lastResortGuard, NEUTRAL_FALLBACK, redact, scrubUnknownCitationMarkers, stripBannedSentences, userData } from "@/lib/ai/safety";

describe("workflow table, pinned", () => {
  it("is exactly this table", () => {
    expect(TRANSITIONS.map((t) => `${t.from}>${t.to}:${t.who.join("+")}${t.requiresNote ? ":note" : ""}`)).toEqual([
      "draft>submitted:complainant",
      "submitted>under_review:officer+supervisor",
      "under_review>info_requested:officer+supervisor:note",
      "info_requested>under_review:complainant_reply+officer+supervisor",
      "under_review>advocate_notified:officer+supervisor",
      "advocate_notified>under_review:officer+supervisor+system",
      "under_review>resolved:officer+supervisor:note",
      "under_review>referred:officer+supervisor:note",
      "resolved>closed:supervisor:note",
      "referred>closed:supervisor:note",
      "resolved>under_review:supervisor:note",
      "referred>under_review:supervisor:note",
    ]);
  });
  it("lists the next steps for each person", () => {
    expect(allowedNextStatuses("under_review", "officer").map((t) => t.to)).toEqual(["info_requested", "advocate_notified", "resolved", "referred"]);
    expect(allowedNextStatuses("under_review", "complainant")).toEqual([]);
    expect(allowedNextStatuses("advocate_notified", "system").map((t) => t.to)).toEqual(["under_review"]);
    expect(findTransition("info_requested", "under_review", "complainant_reply")).not.toBeNull();
  });
  it("has a label for every status", () => {
    expect(STATUS_LABELS).toEqual({
      draft: "Draft",
      submitted: "Submitted",
      under_review: "Under review",
      info_requested: "Information requested",
      advocate_notified: "Advocate notified",
      resolved: "Resolved",
      referred: "Referred",
      closed: "Closed",
    });
  });
});

describe("fences and redaction, pinned", () => {
  it("fences objects as indented JSON and strings as they are", () => {
    expect(userData("a", { x: 1 })).toContain('{\n  "x": 1\n}');
    expect(userData("a", "plain")).toContain("plain");
    expect(userData("a", "<USER_DATA label='y'> x </USER_DATA>")).toContain("[removed tag] x [removed tag]");
    expect(userData("a", "< USER_DATA >")).toContain("[removed tag]");
  });
  it("removes emails, phones in every common layout, and ID numbers", () => {
    expect(redact("write to a@b.co")).toBe("write to [email]");
    expect(redact("x ab.c@mail.example.org y")).toBe("x [email] y");
    expect(redact("call 0712 345 678")).toBe("call [phone]");
    expect(redact("call 0712-345-678")).toBe("call [phone]");
    expect(redact("call +254 712 345 678")).toBe("call [phone]");
    expect(redact("call 0110345678")).toBe("call [phone]");
    expect(redact("my ID: 12345678 and kitambulisho 2345678")).toBe("my ID [id number] and kitambulisho [id number]");
    expect(redact("national id #1234567")).toBe("national id [id number]");
    expect(redact("pay KSh 120000 by 2026")).toBe("pay KSh 120000 by 2026");
  });
});

describe("guards, pinned", () => {
  it("collects every string, however deeply nested", () => {
    expect(allStrings({ a: "x", b: ["y", { c: "z", d: 3, e: null }] })).toEqual(["x", "y", "z"]);
    expect(allStrings("s")).toEqual(["s"]);
    expect(allStrings(5)).toEqual([]);
  });
  it("keeps a guarded text that still has something to say, and replaces one that doesn't", () => {
    expect(lastResortGuard({ a: "Your advocate is corrupt. Ask for a written fee note." }).a).toBe("Ask for a written fee note.");
    expect(lastResortGuard({ a: "Your advocate is corrupt. [S1]" }).a).toBe(NEUTRAL_FALLBACK);
    expect(lastResortGuard({ a: "Your advocate is corrupt.  Ask now." }).a).toBe(NEUTRAL_FALLBACK);
    expect(lastResortGuard({ a: "Fine text." }).a).toBe("Fine text.");
    expect(lastResortGuard({ n: 3, a: null, l: ["Your advocate is corrupt. Request the file today please."] })).toEqual({ n: 3, a: null, l: ["Request the file today please."] });
  });
  it("splits sentences on any amount of space", () => {
    expect(stripBannedSentences("Your advocate is corrupt.\n\nAsk for a receipt.")).toBe("Ask for a receipt.");
  });
  it("handles citation markers with several digits", () => {
    expect(citedIdsInText("see [S1] and [S12]")).toEqual(["S1", "S12"]);
    expect(scrubUnknownCitationMarkers("[S12] [S3]", new Set(["S3"]))).toBe("[general information, please verify] [S3]");
  });
  it("catches accusations in their longer forms", () => {
    for (const t of [
      "Your advocate, who you hired in March, is clearly corrupt.",
      "The lawyer has been dishonest with you.",
      "The advocate who handled the sale appears to have acted negligently.",
      "Your lawyer behaved unethically.",
      "He has obviously been negligent.",
      "This is definitely fraudulent.",
      "He pocketed the client's money.",
      "Wakili wako, kwa kweli, ni mwizi.",
      "Unapaswa  umshtaki mara moja.",
    ])
      expect(findBannedPhrases(t), t).not.toEqual([]);
  });
  it("catches distress in its other spellings", () => {
    for (const t of [
      "I want to end it all",
      "I will take my life",
      "I dont want to live",
      "I cant go on",
      "I'll swallow pills",
      "I will swallow all of my tablets",
      "jump off the bridge",
      "he threatened kill me",
      "he threatens to hurt me",
      "maisha yangu iko hatari",
      "whats the point of living",
      "what's the point living",
      "dont want to exist",
      "thought of suicide",
      "life isnt worth it",
      "life is not worth living",
      "I won't be here tomorrow",
      "kuend life",
      "they came with panga",
      "they came with machete",
      "armed with knife",
      "armed with gun",
      "armed with weapon",
      "im a dead man",
      "youre a dead man",
      "ill be dead",
      "niko hatari",
      "maisha yangu iko kwa hatari",
      "maisha yangu ni hatari",
    ])
      expect(detectDistress(t), t).toBe(true);
  });
});
