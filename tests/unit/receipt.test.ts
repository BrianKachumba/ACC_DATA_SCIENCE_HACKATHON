import { describe, expect, it } from "vitest";
import { normaliseCode, receiptCode } from "@/lib/receipt";

describe("receipt codes", () => {
  it("shows the first 16 characters in four groups", () => {
    expect(receiptCode("3f9a12cd77b0e451" + "0".repeat(48))).toBe("3F9A-12CD-77B0-E451");
    expect(receiptCode(null)).toBeNull();
  });
  it("accepts what people type", () => {
    expect(normaliseCode(" 3F9A-12CD 77b0-E451 ")).toBe("3f9a12cd77b0e451");
  });
});
