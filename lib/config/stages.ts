// The case journey (Spec Section 8). Stages and form questions are FIXED here, never
// invented by the AI, so forms are predictable and testable. Edit wording freely.

export const STAGES = ["S1", "S2", "S3", "S4", "S5", "S6"] as const;
export type StageCode = (typeof STAGES)[number];

export const STAGE_INFO: Record<StageCode, { name: string; description: string }> = {
  S1: { name: "Considering", description: "Thinking about starting a legal process. You may not have an advocate yet." },
  S2: { name: "Choosing an advocate", description: "Looking for, or have just engaged, an advocate. Discussing fees and terms." },
  S3: { name: "Filed or pre-trial", description: "The case is filed. Documents are being exchanged, or there is mediation or mentions." },
  S4: { name: "Hearing or trial", description: "Hearings are underway, with witnesses and evidence." },
  S5: { name: "Judgment or after", description: "Judgment given or awaited, an appeal, or carrying out court orders." },
  S6: { name: "Dispute with my advocate", description: "I want to question my advocate's conduct, fees, money held, file release or communication." },
};

export const CASE_TYPES = [
  "Land",
  "Family and succession",
  "Criminal",
  "Employment",
  "Commercial and debt",
  "Personal injury",
  "Other",
] as const;

export const KENYA_COUNTIES = [
  "Baringo", "Bomet", "Bungoma", "Busia", "Elgeyo-Marakwet", "Embu", "Garissa", "Homa Bay", "Isiolo",
  "Kajiado", "Kakamega", "Kericho", "Kiambu", "Kilifi", "Kirinyaga", "Kisii", "Kisumu", "Kitui", "Kwale",
  "Laikipia", "Lamu", "Machakos", "Makueni", "Mandera", "Marsabit", "Meru", "Migori", "Mombasa",
  "Murang'a", "Nairobi", "Nakuru", "Nandi", "Narok", "Nyamira", "Nyandarua", "Nyeri", "Samburu", "Siaya",
  "Taita-Taveta", "Tana River", "Tharaka-Nithi", "Trans Nzoia", "Turkana", "Uasin Gishu", "Vihiga",
  "Wajir", "West Pokot",
] as const;

export type QuestionType = "text" | "textarea" | "yesno" | "yesnopartly" | "date" | "number" | "select" | "multiselect";

export type Question = {
  id: string;
  label: string;
  type: QuestionType;
  required?: boolean;
  help?: string;
  options?: string[];
};

/** Value stored when the user ticks "I do not know". */
export const UNKNOWN = "__unknown__";

export const COMMON_QUESTIONS: Question[] = [
  { id: "has_advocate", label: "Do you have an advocate for this matter?", type: "yesno", required: true },
  { id: "matter_started", label: "When did the matter start?", type: "date", help: "An approximate date is fine." },
  {
    id: "last_advocate_contact",
    label: "When did you last hear from your advocate?",
    type: "date",
    help: "Leave as 'I do not know' if you have no advocate.",
  },
  { id: "outcome_wanted", label: "What outcome do you want, in your own words?", type: "textarea", required: true },
];

export const STAGE_QUESTIONS: Record<StageCode, Question[]> = {
  S1: [
    { id: "what_happened", label: "What happened, and when?", type: "textarea", required: true },
    { id: "deadlines_mentioned", label: "Have any deadlines or time limits been mentioned to you?", type: "textarea" },
    { id: "documents_held", label: "What documents do you hold?", type: "textarea" },
    { id: "tried_negotiation", label: "Have you tried negotiation or mediation?", type: "yesno" },
    { id: "good_outcome", label: "What would you accept as a good outcome?", type: "textarea" },
    { id: "biggest_worry", label: "What worries you most?", type: "textarea" },
    { id: "spoken_to_advocate", label: "Have you spoken to any advocate yet, and what did they say?", type: "textarea" },
  ],
  S2: [
    { id: "how_found", label: "How did you find your advocate?", type: "text" },
    { id: "written_agreement", label: "Is there a written agreement or engagement letter?", type: "yesno", required: true },
    {
      id: "fee_structure",
      label: "How were fees explained?",
      type: "select",
      options: ["Fixed fee", "Hourly", "Percentage of the outcome", "In stages", "Not explained"],
    },
    { id: "amount_paid", label: "How much have you paid so far (KES)?", type: "number" },
    { id: "receipts", label: "Did you get receipts for what you paid?", type: "yesnopartly" },
    { id: "chances_said", label: "What did the advocate say your chances are?", type: "textarea" },
    { id: "day_to_day_handler", label: "Who will actually handle the matter day to day?", type: "text" },
    { id: "update_frequency", label: "How often do you expect updates?", type: "text" },
  ],
  S3: [
    { id: "court_case_number", label: "Which court, and what is the case number?", type: "text" },
    { id: "what_filed", label: "What was filed, by whom and when?", type: "textarea", required: true },
    { id: "other_side_claims", label: "What does the other side claim?", type: "textarea" },
    { id: "next_date", label: "What is the next date, and what is it for?", type: "text" },
    { id: "asked_to_sign", label: "What have you been asked to sign or agree to?", type: "textarea" },
    { id: "sign_explained", label: "Was what you were asked to sign explained to you?", type: "yesnopartly" },
    { id: "settlement_proposed", label: "Has anyone proposed settlement or mediation, and on what terms?", type: "textarea" },
    { id: "documents_given", label: "What documents have you given your advocate?", type: "textarea" },
    { id: "received_copies", label: "Have you received copies of the documents filed in court?", type: "yesnopartly" },
  ],
  S4: [
    { id: "last_hearing", label: "What happened at the last hearing?", type: "textarea", required: true },
    { id: "witnesses_documents", label: "Which witnesses or documents were used?", type: "textarea" },
    { id: "adjournments_count", label: "How many adjournments have there been?", type: "number" },
    { id: "adjournments_detail", label: "Who asked for the adjournments, and why?", type: "textarea" },
    { id: "adjournment_reason_explained", label: "Were the reasons for adjournments explained to you?", type: "yesnopartly" },
    { id: "advocate_before_after", label: "What did your advocate tell you before and after the hearing?", type: "textarea" },
    { id: "next_hearing", label: "Next hearing date and purpose?", type: "text" },
    { id: "left_out", label: "Was anything left out or not explained?", type: "textarea" },
  ],
  S5: [
    { id: "outcome", label: "What was the outcome?", type: "textarea", required: true },
    { id: "decision_date", label: "Date of the decision?", type: "date" },
    { id: "copy_given", label: "Were you given a copy of the judgment?", type: "yesno" },
    { id: "time_limit_told", label: "What time limit were you told for an appeal or other steps?", type: "text" },
    { id: "advocate_recommendation", label: "What did your advocate recommend, and why?", type: "textarea" },
    { id: "money_property_status", label: "Is there money or property to be paid or transferred? What is its status?", type: "textarea" },
  ],
  S6: [
    { id: "concern_one_sentence", label: "What is your concern, in one sentence?", type: "text", required: true },
    { id: "dates_amounts", label: "What dates and amounts are involved?", type: "textarea" },
    { id: "amount_paid", label: "Total amount paid to the advocate (KES), if any", type: "number" },
    { id: "has_receipts", label: "Do you have receipts for those payments?", type: "yesnopartly" },
    { id: "what_asked", label: "What did you ask your advocate to do, and when?", type: "textarea" },
    { id: "their_response", label: "What did they say or do?", type: "textarea" },
    { id: "raised_in_writing", label: "Have you raised it with them in writing?", type: "yesno" },
    { id: "written_reply", label: "If yes, what was the reply?", type: "textarea" },
    {
      id: "proof_documents",
      label: "Which documents support your account?",
      type: "multiselect",
      options: ["Receipts", "Messages (SMS, WhatsApp, email)", "Letters", "Engagement letter or fee agreement", "Court documents", "None yet"],
    },
    { id: "outcome_from_acc", label: "What outcome do you want from the ACC?", type: "textarea", required: true },
  ],
};

export function questionsFor(stage: StageCode): Question[] {
  return [...COMMON_QUESTIONS, ...STAGE_QUESTIONS[stage]];
}

export function isStage(v: unknown): v is StageCode {
  return typeof v === "string" && (STAGES as readonly string[]).includes(v);
}
