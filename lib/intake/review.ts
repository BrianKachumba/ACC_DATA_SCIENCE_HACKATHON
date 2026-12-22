// Turns the AI's intake extraction into what the officer reviews: every field with its evidence
// status and where it sits in the original text, the checks shown at the top, and (after the
// officer's edits) the complaint pack that is stored. Pure functions, unit tested.
import { ACC_CONFIG } from "@/lib/config/acc";
import { normaliseLsk } from "@/lib/lsk";
import type { ComplaintPack, FactSource, IntakeExtractionOutput } from "@/lib/ai/schemas";
import { locateQuote, quoteSupportsValue, type Span } from "./quotes";

export type IntakeChannel = "email" | "letter" | "walk_in" | "phone";

export const CHANNEL_SOURCE: Record<IntakeChannel, FactSource> = {
  email: "from_email",
  letter: "from_letter",
  walk_in: "officer_noted",
  phone: "officer_noted",
};

export type ReviewedFact = {
  key: string;
  label: string;
  value: string;
  quote: string | null;
  span: Span | null;
  /** The quote is in the text AND (for names, numbers, amounts) the value is inside the quote. */
  verified: boolean;
};

export type IntakeReview = {
  facts: ReviewedFact[];
  verifiedCount: number;
  totalCount: number;
  missing: string[];
  flags: { kind: "wrong_body" | "enquiry" | "multiple" | "not_advocate"; message: string }[];
  form: IntakeFormDraft;
};

export type IntakeFormDraft = {
  advocate: { name: string; lsk_number: string; firm: string };
  complainant: { name: string; county: string };
  case_type: string;
  category: string;
  chronology: { date: string; fact: string; key: string }[];
  issues_raised: { text: string; key: string }[];
  documents_list: { text: string; key: string }[];
  outcome_sought: string;
  outcome_key: string | null;
  amounts: string[];
};

function fact(key: string, label: string, value: string, quote: string | null, source: string, kind: "text" | "amount" | "paraphrase"): ReviewedFact {
  const span = locateQuote(quote, source);
  const valueOk = kind === "paraphrase" || (quote ? quoteSupportsValue(value, quote, kind) : false);
  return { key, label, value, quote, span, verified: !!span && valueOk };
}

const MONEY_CATEGORIES = new Set(["Fees or overcharging", "Handling of client money"]);

export function buildIntakeReview(x: IntakeExtractionOutput, source: string): IntakeReview {
  const facts: ReviewedFact[] = [];
  const add = (f: ReviewedFact) => (facts.push(f), f);

  const advName = x.advocate_name ? add(fact("advocate_name", "Advocate's name", x.advocate_name.value, x.advocate_name.quote, source, "text")) : null;
  const lskRaw = x.advocate_lsk_number ? add(fact("advocate_lsk", "LSK number", x.advocate_lsk_number.value, x.advocate_lsk_number.quote, source, "text")) : null;
  const lsk = lskRaw && lskRaw.verified ? normaliseLsk(lskRaw.value) : null;
  if (lskRaw && !normaliseLsk(lskRaw.value)) lskRaw.verified = false;
  const firm = x.advocate_firm ? add(fact("advocate_firm", "Firm", x.advocate_firm.value, x.advocate_firm.quote, source, "text")) : null;
  const cName = x.complainant_name ? add(fact("complainant_name", "Complainant's name", x.complainant_name.value, x.complainant_name.quote, source, "text")) : null;
  const county = x.complainant_county ? add(fact("county", "County", x.complainant_county.value, x.complainant_county.quote, source, "text")) : null;
  x.amounts.forEach((a, i) => add(fact(`amount_${i}`, "Amount", a.value, a.quote, source, "amount")));
  const chronology = x.chronology.map((c, i) => {
    add(fact(`chron_${i}`, c.date ? `Event on ${c.date}` : "Event (no date)", c.fact, c.quote, source, "paraphrase"));
    return { date: c.date ?? "", fact: c.fact, key: `chron_${i}` };
  });
  const issues = x.issues_raised.map((c, i) => (add(fact(`issue_${i}`, "Issue raised", c.value, c.quote, source, "paraphrase")), { text: c.value, key: `issue_${i}` }));
  const docs = x.documents_list.map((c, i) => (add(fact(`doc_${i}`, "Document mentioned", c.value, c.quote, source, "paraphrase")), { text: c.value, key: `doc_${i}` }));
  const outcome = x.outcome_sought ? add(fact("outcome", "Outcome sought", x.outcome_sought.value, x.outcome_sought.quote, source, "paraphrase")) : null;

  // Missing items an officer needs, decided by code (the AI's own list is added after).
  const missing: string[] = [];
  if (!advName?.verified) missing.push("The advocate's name was not found in the text.");
  if (!lsk) missing.push("No LSK number was found in the text. Ask the complainant, or look the advocate up on the LSK register.");
  if (!chronology.some((c) => c.date)) missing.push("No dates were found. Ask when the main events happened.");
  if (MONEY_CATEGORIES.has(x.suggested_category) && !x.amounts.length) missing.push("No amount of money was found for a fees or client-money complaint.");
  if (!x.documents_list.length) missing.push("No documents are mentioned. Ask for receipts, letters or messages.");
  for (const m of x.missing_information) if (!missing.some((k) => k.toLowerCase().includes(m.toLowerCase().slice(0, 20)))) missing.push(m);

  const flags: IntakeReview["flags"] = [];
  if (x.wrong_body) {
    const body = ACC_CONFIG.otherBodies.find((b) => b.key === x.wrong_body);
    flags.push({ kind: "wrong_body", message: `This may be for another body: ${body?.name ?? x.wrong_body} (${body?.handles ?? ""}). This is a suggestion only; the officer decides.` });
  } else if (!x.is_advocate_complaint) {
    flags.push({ kind: "not_advocate", message: "This may not be a complaint about an advocate. Please check before registering it." });
  }
  if (x.enquiry_only) flags.push({ kind: "enquiry", message: "This looks like an enquiry, not a complaint. It may need a reply rather than a complaint file." });
  if (x.multiple_complaints) flags.push({ kind: "multiple", message: "This message may hold more than one complaint. Consider registering each one separately." });

  return {
    facts,
    verifiedCount: facts.filter((f) => f.verified).length,
    totalCount: facts.length,
    missing,
    flags,
    form: {
      advocate: { name: advName?.value ?? "", lsk_number: lsk ?? "", firm: firm?.value ?? "" },
      complainant: { name: cName?.value ?? "", county: county?.value ?? "" },
      case_type: x.case_type ?? "",
      category: x.suggested_category,
      chronology,
      issues_raised: issues,
      documents_list: docs,
      outcome_sought: outcome?.value ?? "",
      outcome_key: outcome ? "outcome" : null,
      amounts: x.amounts.map((a) => a.value),
    },
  };
}

export type IntakeConfirmInput = {
  channel: IntakeChannel;
  received_on: string; // YYYY-MM-DD
  officer_name: string | null;
  read_back: boolean;
  contact: { name: string | null; phone: string | null; email: string | null; county: string | null };
  advocate: { name: string | null; lsk_number: string | null; firm: string | null };
  case_type: string | null;
  category: ComplaintPack["suggested_category"];
  chronology: { date: string; fact: string }[];
  issues_raised: string[];
  documents_list: string[];
  outcome_sought: string;
  missing_information: string[];
  facts_verified: number;
  facts_total: number;
};

/** The pack stored for an intake complaint: same shape as a portal complaint, labelled by source. */
export function intakeToPack(i: IntakeConfirmInput): ComplaintPack {
  const source = CHANNEL_SOURCE[i.channel];
  const blank = (s: string | null | undefined) => (s && s.trim() ? s.trim() : null);
  return {
    complainant_details: { name: blank(i.contact.name), phone: blank(i.contact.phone), email: blank(i.contact.email), county: blank(i.contact.county) },
    case_type: blank(i.case_type),
    assisted: null,
    intake: {
      channel: i.channel,
      received_on: i.received_on,
      officer_name: i.officer_name,
      read_back: i.read_back,
      facts_verified: i.facts_verified,
      facts_total: i.facts_total,
    },
    advocate_details: { name: blank(i.advocate.name), lsk_number: normaliseLsk(i.advocate.lsk_number) ?? blank(i.advocate.lsk_number), firm: blank(i.advocate.firm) },
    suggested_category: i.category,
    chronology: [...i.chronology]
      .filter((c) => c.fact.trim())
      .sort((a, b) => (a.date || "9999").localeCompare(b.date || "9999"))
      .map((c) => ({ date: c.date || "Date not given", fact: c.fact.trim(), milestone_id: null, source })),
    issues_raised: i.issues_raised.map((x) => x.trim()).filter(Boolean),
    documents_list: i.documents_list.map((x) => x.trim()).filter(Boolean),
    outcome_sought: i.outcome_sought.trim(),
    missing_information: i.missing_information,
  };
}

/** How the record speaks: the complainant never confirmed an officer-entered complaint. */
export function intakeAttribution(intake: NonNullable<ComplaintPack["intake"]>): string {
  const when = new Date(`${intake.received_on}T12:00:00+03:00`).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
  const how = { email: "by email", letter: "by letter", walk_in: "in person at an ACC desk", phone: "by phone" }[intake.channel];
  return `As received ${how} on ${when}${intake.officer_name ? `, registered by ${intake.officer_name}` : ""}.${intake.read_back ? " The officer read this summary back to the complainant." : " Not yet confirmed by the complainant."}`;
}

export const SOURCE_LABELS: Record<FactSource, string> = {
  user_stated: "user stated",
  from_email: "from email",
  from_letter: "from letter",
  officer_noted: "officer noted",
};
