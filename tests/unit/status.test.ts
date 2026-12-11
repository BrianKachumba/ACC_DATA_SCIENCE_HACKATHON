import { describe, expect, it } from "vitest";
import { findTransition, allowedNextStatuses } from "@/lib/workflow/status";

describe("Complaint status workflow", () => {
  it("allows the documented transitions", () => {
    expect(findTransition("submitted", "under_review", "officer")).toBeTruthy();
    expect(findTransition("under_review", "info_requested", "officer")?.requiresNote).toBe(true);
    expect(findTransition("info_requested", "under_review", "complainant_reply")).toBeTruthy();
    expect(findTransition("under_review", "resolved", "officer")?.requiresNote).toBe(true);
    expect(findTransition("resolved", "closed", "supervisor")).toBeTruthy();
  });
  it("blocks everything else", () => {
    expect(findTransition("submitted", "resolved", "officer")).toBeNull();
    expect(findTransition("resolved", "closed", "officer")).toBeNull();
    expect(findTransition("closed", "under_review", "supervisor")).toBeNull();
    expect(findTransition("under_review", "resolved", "complainant")).toBeNull();
    expect(findTransition("under_review", "closed", "admin")).toBeNull();
  });
  it("the AI ('system') can never resolve or close", () => {
    expect(allowedNextStatuses("under_review", "system")).toEqual([]);
  });
});
