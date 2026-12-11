import { describe, expect, it } from "vitest";
import { complaintEmbeddingText } from "@/lib/similar-text";

describe("Similar-complaint text", () => {
  it("uses the wording only: no names, phone numbers or emails", () => {
    const t = complaintEmbeddingText({
      complainant_details: { name: "Otieno Ochieng", phone: "0712345678", email: "o@example.com", county: "Kisumu" },
      advocate_details: { name: "Benson K. Omondi", lsk_number: "DEMO/1", firm: null },
      suggested_category: "Fees or overcharging",
      case_type: "Land",
      issues_raised: ["Omondi did not issue a receipt to Otieno. Call 0712 345 678."],
      chronology: [{ date: "2026-10-01", fact: "Otieno paid 80,000 shillings.", milestone_id: null, source: "user_stated" }],
      outcome_sought: "Refund",
      documents_list: [],
      missing_information: [],
    });
    expect(t).toContain("Fees or overcharging");
    expect(t).toContain("80,000");
    for (const leak of ["Otieno", "Omondi", "Ochieng", "0712", "o@example.com", "Kisumu"]) expect(t).not.toContain(leak);
  });
  it("handles an empty pack", () => expect(complaintEmbeddingText(null)).toBe(""));
});
