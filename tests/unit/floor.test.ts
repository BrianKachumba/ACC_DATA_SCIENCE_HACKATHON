import { describe, expect, it } from "vitest";
import { maxUrgency, urgencyWithFloor } from "@/lib/floor";

describe("the AI can only make things stricter", () => {
  it("takes the higher urgency", () => {
    expect(maxUrgency("low", "high")).toBe("high");
    expect(maxUrgency("high", "low")).toBe("high");
    expect(maxUrgency("medium", "medium")).toBe("medium");
  });
  it("lets the rule raise the AI's urgency and says so, but never lowers it", () => {
    const up = urgencyWithFloor({ urgency: "low", reason: "No deadline." }, { urgency: "high", reason: 'Mentions "auction".' });
    expect(up).toMatchObject({ urgency: "high", raisedByRule: true });
    expect(up.reason).toMatch(/rule floor raised it/);
    expect(urgencyWithFloor({ urgency: "high", reason: "Court date." }, { urgency: "low", reason: "" })).toMatchObject({ urgency: "high", raisedByRule: false });
  });
});
