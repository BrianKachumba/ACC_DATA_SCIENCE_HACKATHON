import { describe, expect, it } from "vitest";
import { amountDigits, findContacts, locateQuote, quoteSupportsValue } from "@/lib/intake/quotes";
import { buildIntakeReview, intakeAttribution, intakeToPack } from "@/lib/intake/review";
import { acknowledgement } from "@/lib/intake/ack";
import { DEMO_INTAKE_EMAIL } from "@/lib/intake/demo";
import { redact } from "@/lib/ai/safety";
import { ComplaintPack, IntakeExtractionOutput } from "@/lib/ai/schemas";

const src = DEMO_INTAKE_EMAIL;

describe("locateQuote", () => {
  it("finds a quote despite different spacing, line breaks, case and punctuation", () => {
    const span = locateQuote("I paid him KES 80,000 cash for the transfer", src)!;
    expect(span).not.toBeNull();
    expect(src.slice(span.start, span.end)).toContain("80,000");
    expect(locateQuote("i   paid him kes 80 000 cash", src)).not.toBeNull();
  });
  it("finds Kiswahili quotes in mixed text", () => {
    expect(locateQuote("Aliniahidi kwamba title itakuwa tayari", src)).not.toBeNull();
  });
  it("matches redaction placeholders the AI saw", () => {
    const redacted = redact(src);
    expect(redacted).toContain("[phone]");
    expect(locateQuote("You can reach me on [phone]", src)).not.toBeNull();
  });
  it("rejects invented or altered quotes", () => {
    expect(locateQuote("I paid him KES 90,000 cash", src)).toBeNull();
    expect(locateQuote("he stole my money", src)).toBeNull();
    expect(locateQuote("paid", src)).toBeNull(); // one short word is not evidence
    expect(locateQuote("", src)).toBeNull();
  });
  it("does not match inside a longer word", () => {
    expect(locateQuote("cash for", "cashier for")).toBeNull();
  });
});

describe("value checks", () => {
  it("amounts", () => {
    expect(amountDigits("80k")).toBe("80000");
    expect(amountDigits("1.6M")).toBe("1600000");
    expect(quoteSupportsValue("80,000", "I paid him KES 80,000 cash", "amount")).toBe(true);
    expect(quoteSupportsValue("80,000", "I paid him 80k", "amount")).toBe(true);
    expect(quoteSupportsValue("90,000", "I paid him KES 80,000 cash", "amount")).toBe(false);
  });
  it("names must be inside the quote", () => {
    expect(quoteSupportsValue("Benson K. Omondi", "Advocate Benson K. Omondi of Omondi & Associates")).toBe(true);
    expect(quoteSupportsValue("John Kamau", "Advocate Benson K. Omondi of Omondi & Associates")).toBe(false);
  });
  it("finds contact details without AI", () => {
    const c = findContacts(src, ["acc@ag.go.ke"]);
    expect(c.phones).toEqual(["0700 000 002"]);
    expect(c.emails).toContain("otieno.demo@example.com");
  });
});

const extraction = IntakeExtractionOutput.parse({
  language: "mixed",
  is_advocate_complaint: true,
  enquiry_only: false,
  multiple_complaints: false,
  wrong_body: null,
  complainant_name: { value: "Otieno Ochieng", quote: "Otieno Ochieng Kisumu" },
  complainant_county: { value: "Kisumu", quote: "a plot I bought in Kisumu" },
  advocate_name: { value: "Benson K. Omondi", quote: "Advocate Benson K. Omondi of Omondi & Associates" },
  advocate_lsk_number: { value: "P.105/9999/10", quote: "LSK number P.105/9999/10" }, // invented: not in the text
  advocate_firm: { value: "Omondi & Associates", quote: "Omondi & Associates, Kisumu" },
  case_type: "Land",
  suggested_category: "Handling of client money",
  chronology: [
    { date: "2026-10-14", fact: "The complainant states that they paid the advocate 80,000 shillings.", quote: "On 14th October 2026 I paid him KES 80,000 cash" },
    { date: "2026-10-30", fact: "The complainant states the advocate stopped answering calls.", quote: "he does not answer any calls since 20 October" }, // paraphrased quote
  ],
  amounts: [{ value: "80,000", quote: "I paid him KES 80,000 cash" }, { value: "100,000", quote: "I paid him KES 80,000 cash" }],
  issues_raised: [{ value: "No receipt for money paid", quote: "he never gave me any receipt" }],
  documents_list: [{ value: "Sale agreement", quote: "I have the sale agreement for the plot" }],
  outcome_sought: { value: "Transfer completed or refund", quote: "I want the transfer completed or my money refunded" },
  missing_information: ["Copy of any receipt"],
  confidence: "medium",
});

describe("buildIntakeReview", () => {
  const r = buildIntakeReview(extraction, src);
  const by = (k: string) => r.facts.find((f) => f.key === k)!;
  it("verifies facts whose quote is in the text and whose value is in the quote", () => {
    expect(by("advocate_name").verified).toBe(true);
    expect(by("amount_0").verified).toBe(true);
    expect(by("chron_0").verified).toBe(true);
    expect(by("outcome").verified).toBe(true);
  });
  it("flags invented quotes and values", () => {
    expect(by("advocate_lsk").verified).toBe(false); // quote not in text
    expect(by("chron_1").verified).toBe(false); // paraphrased, not verbatim
    expect(by("amount_1").verified).toBe(false); // real quote, wrong amount
    expect(r.verifiedCount).toBe(r.totalCount - 3);
  });
  it("does not prefill an unverified LSK number and asks for it", () => {
    expect(r.form.advocate.lsk_number).toBe("");
    expect(r.missing.some((m) => m.includes("LSK"))).toBe(true);
  });
  it("adds wrong-body, enquiry and multiple-complaint flags from config", () => {
    const r2 = buildIntakeReview({ ...extraction, is_advocate_complaint: false, wrong_body: "judiciary", enquiry_only: true, multiple_complaints: true }, src);
    expect(r2.flags.map((f) => f.kind)).toEqual(["wrong_body", "enquiry", "multiple"]);
    expect(r2.flags[0].message).toContain("Judicial Service Commission");
  });
});

describe("intakeToPack and acknowledgement", () => {
  const input = {
    channel: "email" as const,
    received_on: "2026-12-01",
    officer_name: "Officer Mwangi",
    read_back: false,
    contact: { name: "Otieno Ochieng", phone: "0700 000 002", email: null, county: "Kisumu" },
    advocate: { name: "Benson K. Omondi", lsk_number: "p.105/1234/15", firm: "" },
    case_type: "Land",
    category: "Handling of client money" as const,
    chronology: [
      { date: "2026-10-30", fact: "Stopped answering calls." },
      { date: "2026-10-14", fact: "Paid 80,000." },
      { date: "", fact: "  " },
    ],
    issues_raised: ["No receipt", " "],
    documents_list: ["Sale agreement"],
    outcome_sought: "Refund",
    missing_information: [],
    facts_verified: 9,
    facts_total: 12,
  };
  it("builds a valid pack labelled by source, sorted by date", () => {
    const pack = ComplaintPack.parse(intakeToPack(input));
    expect(pack.chronology.map((c) => c.date)).toEqual(["2026-10-14", "2026-10-30"]);
    expect(pack.chronology.every((c) => c.source === "from_email")).toBe(true);
    expect(pack.advocate_details.lsk_number).toBe("P.105/1234/15");
    expect(pack.advocate_details.firm).toBeNull();
    expect(pack.issues_raised).toEqual(["No receipt"]);
    expect(intakeAttribution(pack.intake!)).toMatch(/^As received by email on 1 December 2026, registered by Officer Mwangi\. Not yet confirmed/);
  });
  it("walk-in notes are labelled as officer noted", () => {
    const pack = intakeToPack({ ...input, channel: "walk_in", read_back: true });
    expect(pack.chronology[0].source).toBe("officer_noted");
    expect(intakeAttribution(pack.intake!)).toContain("read this summary back");
  });
  it("acknowledgement in English and Kiswahili carries the reference and makes no finding", () => {
    const a = { name: "Otieno", advocateName: "Benson K. Omondi", channel: "email" as const, receivedOn: "2026-12-01", reference: "ACC-2026-000042", dueDate: "2026-12-31", officerName: "Officer Mwangi" };
    const en = acknowledgement(a, "en");
    const sw = acknowledgement(a, "sw");
    expect(en).toContain("ACC-2026-000042");
    expect(en).toContain("does not mean the Commission has made any finding");
    expect(en).toContain("31 December 2026");
    expect(sw).toContain("ACC-2026-000042");
    expect(sw).toContain("kwa barua pepe");
  });
});
