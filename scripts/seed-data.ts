// Demo / test data for HakiLens. ALL PEOPLE, ADVOCATES AND CASES ARE FICTIONAL.
// Advocate LSK numbers use the DEMO/ prefix so they can never match a real advocate.
// Dates are relative to "today" (days ago), so the data always looks current.

export const DEMO_EMAIL_SUFFIX = ".demo@example.com";
export const email = (name: string) => `${name}${DEMO_EMAIL_SUFFIX}`;

export type Item = { text: string; source: "user_said" | "assumed" };
const said = (text: string): Item => ({ text, source: "user_said" });
const assumed = (text: string): Item => ({ text, source: "assumed" });

export type SeedStaff = { key: string; name: string; role: "officer" | "supervisor" | "admin" };

export const STAFF: SeedStaff[] = [
  { key: "officer.achieng", name: "Officer Achieng Owino", role: "officer" },
  { key: "officer.mwangi", name: "Officer David Mwangi", role: "officer" },
  { key: "officer.halima", name: "Officer Halima Noor", role: "officer" },
  { key: "officer.kiptoo", name: "Officer Brian Kiptoo", role: "officer" },
  { key: "supervisor.wekesa", name: "Supervisor Esther Wekesa", role: "supervisor" },
  { key: "admin", name: "HakiLens Demo Admin", role: "admin" },
];

export type SeedMilestone = {
  ref: string;
  daysAgo: number;
  kind: "event" | "advocate_advice" | "decision" | "document" | "payment" | "other";
  text: string;
  advice?: string;
};

export type SeedComplaint = {
  status: "submitted" | "under_review" | "info_requested" | "resolved" | "referred" | "closed";
  submittedDaysAgo: number;
  dueDays?: number; // default 30
  assignedTo?: string; // staff key
  category: string;
  share: string[]; // milestone refs
  chronology: { daysAgo: number; fact: string; ref?: string }[];
  issues: string[];
  documents: string[];
  outcome: string;
  missing: string[];
  triage?: {
    category: string;
    completeness: number;
    urgency: "low" | "medium" | "high";
    urgencyReason: string;
    missing: string[];
    rationale: string;
    overridden?: { to: string; reason: string; by: string };
  };
  events?: { daysAgo: number; by: string; type: "status_change" | "note" | "assignment" | "info_request" | "complainant_reply"; payload: Record<string, unknown> }[];
};

export type SeedCase = {
  key: string; // login name
  name: string;
  phone: string;
  language: "en" | "sw";
  title: string;
  caseType: string;
  county: string;
  court: string | null;
  stage: "S1" | "S2" | "S3" | "S4" | "S5" | "S6";
  advocate: { name: string; lsk: string } | null;
  description: string;
  summary: {
    facts: Item[];
    parties: Item[];
    key_dates: Item[];
    desired_outcome: Item[];
    current_stage_meaning: string;
    unclear_or_missing: string[];
  };
  answers: Record<string, unknown>;
  milestones: SeedMilestone[];
  complaint?: SeedComplaint;
  purpose: string; // what this case is for in testing
};

const REPEAT_ADVOCATE = { name: "Benson K. Omondi", lsk: "DEMO/2019/0457" };

export const CASES: SeedCase[] = [
  // ---------------------------------------------------------------- S3 persona (spec Appendix A)
  {
    key: "wanjiru",
    name: "Wanjiru Kamau",
    phone: "0700000001",
    language: "en",
    title: "Plot boundary dispute with neighbour",
    caseType: "Land",
    county: "Nakuru",
    court: "Environment and Land Court, Nakuru",
    stage: "S3",
    advocate: { name: "James M. Ndegwa", lsk: "DEMO/2015/0112" },
    description:
      "My neighbour Mr. Kariuki claims that about 20 feet along the eastern side of my plot in Bahati belongs to him and has started putting up a fence. I bought the plot in 2014 and have a title deed. In October I hired an advocate who filed a suit at the Environment and Land Court in Nakuru last month. At the first mention the other side asked for more time. My advocate then told me to agree to adjourn the next hearing and said I should not bother getting a surveyor yet because it is expensive. I am worried the fence will be finished before anything is decided. I want the boundary confirmed and the fence removed.",
    summary: {
      facts: [
        said("A neighbour claims about 20 feet on the eastern side of your plot in Bahati and has started building a fence."),
        said("You bought the plot in 2014 and hold a title deed."),
        said("Your advocate filed a suit at the Environment and Land Court, Nakuru, last month."),
        said("Your advocate advised you to agree to adjourn the next hearing and not to get a surveyor yet."),
        assumed("No court order currently stops the fence from being built."),
      ],
      parties: [said("You (plaintiff)"), said("Mr. Kariuki, your neighbour (defendant)"), said("Your advocate, James M. Ndegwa")],
      key_dates: [said("2014: you bought the plot"), said("October 2026: you hired your advocate"), said("Last month: suit filed")],
      desired_outcome: [said("The boundary is confirmed and the fence is removed.")],
      current_stage_meaning:
        "Your case has been filed and is at the early court stage, where documents are exchanged and the court gives dates (mentions) before a full hearing.",
      unclear_or_missing: [
        "Has anyone asked the court for an order to stop the fence while the case continues?",
        "Is there a survey map or beacon certificate for the plot?",
        "What date is the next hearing?",
      ],
    },
    answers: {
      has_advocate: "yes",
      matter_started: "2026-09-15",
      last_advocate_contact: "@days:20",
      outcome_wanted: "Boundary confirmed and the fence removed.",
      court_case_number: "ELC Nakuru, case number not yet given to me",
      what_filed: "A plaint filed by my advocate last month.",
      other_side_claims: "That 20 feet of my eastern boundary is his land.",
      next_date: "Next month, mention for directions",
      asked_to_sign: "A letter agreeing to the adjournment",
      sign_explained: "partly",
      settlement_proposed: "No",
      documents_given: "Title deed copy, sale agreement",
      received_copies: "no",
    },
    milestones: [
      { ref: "w1", daysAgo: 40, kind: "event", text: "Hired advocate James Ndegwa and paid 30,000 deposit." },
      { ref: "w2", daysAgo: 32, kind: "document", text: "Advocate filed the suit at the Environment and Land Court, Nakuru." },
      { ref: "w3", daysAgo: 20, kind: "advocate_advice", text: "Meeting with my advocate after the first mention.", advice: "Agree to adjourn the next hearing, and do not bother getting a surveyor yet because it is expensive." },
      { ref: "w4", daysAgo: 12, kind: "event", text: "Neighbour continued building the fence on the disputed strip." },
    ],
    purpose: "Advice check on adjournment + surveyor (spec persona). Process check should flag copies not received and partly explained signature.",
  },

  // ---------------------------------------------------------------- S6 persona (spec Appendix A)
  {
    key: "otieno",
    name: "Otieno Ochieng",
    phone: "0700000002",
    language: "en",
    title: "Fees paid for land transfer, no receipt",
    caseType: "Commercial and debt",
    county: "Kisumu",
    court: null,
    stage: "S6",
    advocate: REPEAT_ADVOCATE,
    description:
      "In October I paid my advocate Benson Omondi 80,000 shillings in cash at his office in Kisumu to handle the transfer of a plot I bought. He did not give me a receipt and said he would send it later. Since then I have called and sent WhatsApp messages many times asking for the receipt and an update on the transfer. He has not replied for about six weeks. I do not know if any work has been done. I want either the transfer completed or my money refunded, and a receipt for what I paid.",
    summary: {
      facts: [
        said("You paid your advocate 80,000 shillings in cash in October to handle a land transfer."),
        said("You did not receive a receipt."),
        said("You have called and sent WhatsApp messages asking for the receipt and an update."),
        said("Your advocate has not replied for about six weeks."),
        assumed("There is no written engagement letter or fee agreement."),
      ],
      parties: [said("You (client)"), said("Your advocate, Benson K. Omondi")],
      key_dates: [said("October 2026: payment of 80,000 shillings"), said("About six weeks ago: last contact")],
      desired_outcome: [said("The transfer is completed or the money is refunded, with a receipt.")],
      current_stage_meaning: "You want to raise a concern about your advocate's handling of fees and communication.",
      unclear_or_missing: ["Do you have any proof of payment, such as a message confirming you paid?", "Was the scope of work agreed in writing?"],
    },
    answers: {
      has_advocate: "yes",
      matter_started: "@days:55",
      last_advocate_contact: "@days:45",
      outcome_wanted: "Transfer completed or refund, plus a receipt.",
      concern_one_sentence: "I paid 80,000 shillings for a land transfer, got no receipt, and my advocate has not replied for six weeks.",
      dates_amounts: "Paid 80,000 cash on the date of my first meeting in October. Last reply about six weeks ago.",
      amount_paid: 80000,
      has_receipts: "no",
      what_asked: "I asked for a receipt and an update on the transfer, by phone and WhatsApp, several times.",
      their_response: "He said the receipt would come later. Since then, no reply.",
      raised_in_writing: "yes",
      written_reply: "No reply to my WhatsApp messages.",
      proof_documents: ["Messages (SMS, WhatsApp, email)"],
      outcome_from_acc: "Help me get a receipt and either the transfer completed or a refund.",
    },
    milestones: [
      { ref: "o1", daysAgo: 55, kind: "payment", text: "Paid 80,000 shillings cash to advocate Benson Omondi for the land transfer. No receipt given." },
      { ref: "o2", daysAgo: 45, kind: "event", text: "Phone call with my advocate. He said the receipt would come later and the transfer was in progress." },
      { ref: "o3", daysAgo: 30, kind: "event", text: "Sent WhatsApp asking for the receipt and an update. No reply." },
      { ref: "o4", daysAgo: 14, kind: "event", text: "Sent another WhatsApp and called twice. No reply." },
    ],
    purpose: "LIVE DEMO of filing: no complaint yet. Process check flags missing receipt, no fee agreement and no update for over 30 days. Prepare a complaint and submit; the officer then sees it with a real AI triage.",
  },

  // ---------------------------------------------------------------- S1
  {
    key: "amina",
    name: "Amina Hassan",
    phone: "0700000003",
    language: "en",
    title: "Dismissed from work without notice",
    caseType: "Employment",
    county: "Mombasa",
    court: null,
    stage: "S1",
    advocate: null,
    description:
      "I worked as a cashier at a supermarket in Mombasa for four years. On 3 November my supervisor told me not to come back and said I was dismissed because of a stock shortage. I was not given a letter, a hearing or my final pay. I have my payslips and my contract. I have not yet spoken to an advocate. I want my final dues and compensation for being dismissed unfairly.",
    summary: {
      facts: [
        said("You worked as a cashier at a supermarket in Mombasa for four years."),
        said("On 3 November you were told not to come back because of a stock shortage."),
        said("You were not given a letter, a hearing or your final pay."),
      ],
      parties: [said("You (employee)"), said("The supermarket (employer)"), said("Your supervisor")],
      key_dates: [said("3 November 2026: dismissal")],
      desired_outcome: [said("Final dues and compensation for unfair dismissal.")],
      current_stage_meaning: "You are thinking about starting a legal process and have not yet engaged an advocate.",
      unclear_or_missing: ["Have you written to the employer to ask for your dues?", "Are there time limits for employment claims you have been told about?"],
    },
    answers: {
      has_advocate: "no",
      matter_started: "2026-11-03",
      last_advocate_contact: "__unknown__",
      outcome_wanted: "Final dues and compensation.",
      what_happened: "Dismissed verbally on 3 November after a stock shortage, no letter or hearing.",
      deadlines_mentioned: "__unknown__",
      documents_held: "Contract, payslips for 4 years",
      tried_negotiation: "no",
      good_outcome: "Being paid what I am owed.",
      biggest_worry: "That I will run out of time to claim.",
      spoken_to_advocate: "Not yet.",
    },
    milestones: [{ ref: "a1", daysAgo: 37, kind: "event", text: "Supervisor told me verbally that I was dismissed because of a stock shortage." }],
    purpose: "Chat at the 'considering' stage, e.g. 'What happens at this stage?' and 'Are there time limits?'. Expect 'no source found' unless employment law is in the knowledge base.",
  },

  // ---------------------------------------------------------------- S2
  {
    key: "grace",
    name: "Grace Wanjiku",
    phone: "0700000004",
    language: "en",
    title: "Succession of my father's estate",
    caseType: "Family and succession",
    county: "Kiambu",
    court: null,
    stage: "S2",
    advocate: { name: "Ann W. Gitau", lsk: "DEMO/2011/0388" },
    description:
      "My father died in March and left land in Limuru and a bank account. My siblings and I want to file for succession. We met an advocate who said her fee would be 50% of the value of the estate. Nothing was put in writing. She asked for 100,000 shillings upfront. I paid 40,000 and got a receipt for 20,000 only. I want to understand if this is normal before we continue.",
    summary: {
      facts: [
        said("Your father died in March and left land in Limuru and a bank account."),
        said("An advocate proposed a fee of 50% of the estate's value, with nothing in writing."),
        said("You paid 40,000 shillings and received a receipt for 20,000."),
      ],
      parties: [said("You and your siblings (beneficiaries)"), said("Advocate Ann W. Gitau")],
      key_dates: [said("March 2026: your father died")],
      desired_outcome: [said("To understand whether the fee arrangement is normal before continuing.")],
      current_stage_meaning: "You are choosing or have just engaged an advocate and are discussing fees and terms.",
      unclear_or_missing: ["What work exactly was the fee meant to cover?", "Do your siblings agree on who will apply for the grant?"],
    },
    answers: {
      has_advocate: "yes",
      matter_started: "2026-03-20",
      last_advocate_contact: "@days:9",
      outcome_wanted: "A fair fee agreement in writing, then file for succession.",
      how_found: "Recommended by a church member",
      written_agreement: "no",
      fee_structure: "Percentage of the outcome",
      amount_paid: 40000,
      receipts: "partly",
      chances_said: "She said the case is simple.",
      day_to_day_handler: "__unknown__",
      update_frequency: "Not discussed",
    },
    milestones: [
      { ref: "g1", daysAgo: 15, kind: "advocate_advice", text: "First meeting with advocate Ann Gitau.", advice: "My fee is 50% of the value of the estate. Pay 100,000 upfront to start." },
      { ref: "g2", daysAgo: 9, kind: "payment", text: "Paid 40,000 shillings. Receipt given for 20,000 only." },
    ],
    purpose: "Advice check on a percentage fee; Process check flags no written agreement and payments without full receipts.",
  },

  // ---------------------------------------------------------------- S4
  {
    key: "kevin",
    name: "Kevin Mutiso",
    phone: "0700000005",
    language: "en",
    title: "Assault case: repeated adjournments",
    caseType: "Criminal",
    county: "Machakos",
    court: "Machakos Law Courts",
    stage: "S4",
    advocate: { name: "Paul N. Kioko", lsk: "DEMO/2017/0901" },
    description:
      "I was assaulted outside my shop in Machakos in June and the accused was charged. I have a watching brief advocate. The hearing has been adjourned three times. Twice the prosecution said a witness was not available, and once my advocate did not attend. My advocate now says we should not call my second witness, my neighbour who saw everything. Nobody has explained why. I want the case to finish and the accused to answer for what happened.",
    summary: {
      facts: [
        said("You were assaulted outside your shop in Machakos in June and the accused was charged."),
        said("The hearing has been adjourned three times."),
        said("Your advocate advised not to call your second witness, a neighbour who saw the incident."),
        assumed("Your advocate is holding a watching brief, so the prosecution leads the case."),
      ],
      parties: [said("You (complainant in the criminal case)"), said("The accused"), said("The prosecution"), said("Your advocate, Paul N. Kioko")],
      key_dates: [said("June 2026: assault"), said("Three adjournments since then")],
      desired_outcome: [said("The case is finished and the accused answers for what happened.")],
      current_stage_meaning: "Hearings are underway, with witnesses and evidence being presented.",
      unclear_or_missing: ["Who decides which witnesses are called in a criminal case?", "What reason was given for not calling the neighbour?"],
    },
    answers: {
      has_advocate: "yes",
      matter_started: "2026-06-12",
      last_advocate_contact: "@days:6",
      outcome_wanted: "The case finishes and justice is done.",
      last_hearing: "Adjourned again because a prosecution witness was absent.",
      witnesses_documents: "Medical report (P3 form), my statement",
      adjournments_count: 3,
      adjournments_detail: "Twice the prosecution (witness absent), once my advocate did not attend.",
      adjournment_reason_explained: "no",
      advocate_before_after: "He said not to call my neighbour as a witness.",
      next_hearing: "Early next month, hearing",
      left_out: "Why my neighbour will not be called.",
    },
    milestones: [
      { ref: "k1", daysAgo: 90, kind: "event", text: "Hearing adjourned: prosecution witness not available." },
      { ref: "k2", daysAgo: 60, kind: "event", text: "Hearing adjourned: my advocate did not attend." },
      { ref: "k3", daysAgo: 25, kind: "event", text: "Hearing adjourned again: prosecution witness absent." },
      { ref: "k4", daysAgo: 6, kind: "advocate_advice", text: "Call with my advocate before the next hearing.", advice: "We will not call your second witness, the neighbour." },
    ],
    purpose: "Advice check on dropping a witness; Process check flags repeated adjournments without explanation.",
  },

  // ---------------------------------------------------------------- S5 (Swahili user)
  {
    key: "fatuma",
    name: "Fatuma Ali",
    phone: "0700000006",
    language: "sw",
    title: "Hukumu ya deni la biashara",
    caseType: "Commercial and debt",
    county: "Mombasa",
    court: "Mahakama ya Hakimu, Mombasa",
    stage: "S5",
    advocate: { name: "Omar S. Bakari", lsk: "DEMO/2013/0230" },
    description:
      "Mahakama ilitoa hukumu dhidi yangu tarehe 14 Novemba kwamba nilipe shilingi 300,000 kwa msambazaji wa bidhaa. Wakili wangu alisema nisikate rufaa bali nijadiliane mpango wa kulipa polepole. Sijapewa nakala ya hukumu. Sijui muda wa kukata rufaa ni upi. Nataka kuelewa chaguo zangu.",
    summary: {
      facts: [
        said("Mahakama ilitoa hukumu tarehe 14 Novemba kwamba ulipe shilingi 300,000 kwa msambazaji."),
        said("Wakili wako alishauri usikate rufaa bali ujadiliane mpango wa kulipa."),
        said("Hujapewa nakala ya hukumu."),
      ],
      parties: [said("Wewe (mdaiwa)"), said("Msambazaji wa bidhaa (mdai)"), said("Wakili wako, Omar S. Bakari")],
      key_dates: [said("14 Novemba 2026: hukumu")],
      desired_outcome: [said("Kuelewa chaguo zako.")],
      current_stage_meaning: "Hukumu imetolewa; sasa ni hatua ya baada ya hukumu, kama rufaa au utekelezaji.",
      unclear_or_missing: ["Muda wa kukata rufaa ni upi?", "Je, mdai amekubali kujadiliana mpango wa malipo?"],
    },
    answers: {
      has_advocate: "yes",
      matter_started: "2026-02-01",
      last_advocate_contact: "@days:20",
      outcome_wanted: "Kuelewa chaguo zangu na kulipa kwa awamu ikiwezekana.",
      outcome: "Hukumu dhidi yangu, nilipe 300,000.",
      decision_date: "2026-11-14",
      copy_given: "no",
      time_limit_told: "__unknown__",
      advocate_recommendation: "Nisikate rufaa, nijadiliane mpango wa malipo.",
      money_property_status: "Bado sijalipa chochote.",
    },
    milestones: [
      { ref: "f1", daysAgo: 26, kind: "decision", text: "Mahakama ilitoa hukumu: nilipe shilingi 300,000." },
      { ref: "f2", daysAgo: 20, kind: "advocate_advice", text: "Mkutano na wakili wangu baada ya hukumu.", advice: "Usikate rufaa. Tujadiliane na mdai mpango wa kulipa kwa awamu." },
    ],
    purpose: "Swahili: the advice check and chat should answer in Kiswahili. Process check flags no copy of judgment.",
  },

  // ================================================================ Complaints already filed (ACC side)
  {
    key: "kiprono",
    name: "Joseph Kiprono",
    phone: "0700000007",
    language: "en",
    title: "Land sale proceeds not released",
    caseType: "Land",
    county: "Uasin Gishu",
    court: null,
    stage: "S6",
    advocate: REPEAT_ADVOCATE,
    description:
      "My advocate acted for me in selling my land in Eldoret. The buyer paid 1,200,000 shillings into the advocate's account in August. The transfer was registered in September. The advocate has not released the money to me and says he is waiting for clearance. I have the sale agreement and the buyer's bank slip.",
    summary: {
      facts: [
        said("Your advocate acted for you in selling land in Eldoret."),
        said("The buyer paid 1,200,000 shillings into the advocate's account in August."),
        said("The transfer was registered in September and the money has not been released to you."),
      ],
      parties: [said("You (seller)"), said("The buyer"), said("Your advocate, Benson K. Omondi")],
      key_dates: [said("August 2026: buyer paid"), said("September 2026: transfer registered")],
      desired_outcome: [said("Release of the sale proceeds.")],
      current_stage_meaning: "You want to raise a concern about money held by your advocate.",
      unclear_or_missing: ["Has the advocate explained in writing what clearance is pending?"],
    },
    answers: {
      has_advocate: "yes",
      matter_started: "2026-07-10",
      last_advocate_contact: "@days:28",
      outcome_wanted: "Release of 1,200,000 shillings.",
      concern_one_sentence: "My advocate is holding 1,200,000 shillings from my land sale and has not released it.",
      amount_paid: 0,
      has_receipts: "yes",
      raised_in_writing: "yes",
      written_reply: "He said he is waiting for clearance.",
      proof_documents: ["Letters", "Engagement letter or fee agreement", "Court documents"],
      outcome_from_acc: "Help me recover the money.",
    },
    milestones: [
      { ref: "j1", daysAgo: 120, kind: "payment", text: "Buyer paid 1,200,000 shillings into the advocate's client account." },
      { ref: "j2", daysAgo: 85, kind: "document", text: "Transfer registered at the lands office." },
      { ref: "j3", daysAgo: 60, kind: "event", text: "Wrote a letter to the advocate requesting release of the proceeds." },
      { ref: "j4", daysAgo: 28, kind: "advocate_advice", text: "Advocate's reply by phone.", advice: "I am still waiting for clearance before I can release the money." },
    ],
    complaint: {
      status: "under_review",
      submittedDaysAgo: 21,
      assignedTo: "officer.achieng",
      category: "Handling of client money",
      share: ["j1", "j2", "j3", "j4"],
      chronology: [
        { daysAgo: 120, fact: "The complainant states that the buyer paid 1,200,000 shillings into the advocate's account.", ref: "j1" },
        { daysAgo: 85, fact: "The complainant states that the transfer was registered.", ref: "j2" },
        { daysAgo: 60, fact: "The complainant wrote to the advocate requesting release of the proceeds.", ref: "j3" },
        { daysAgo: 28, fact: "The advocate replied that he was waiting for clearance.", ref: "j4" },
      ],
      issues: ["Sale proceeds held by the advocate have not been released after the transfer was registered."],
      documents: ["Sale agreement", "Buyer's bank deposit slip", "Letter requesting release"],
      outcome: "Release of the 1,200,000 shillings sale proceeds.",
      missing: ["Copy of the advocate's written explanation, if any"],
      triage: {
        category: "Handling of client money",
        completeness: 85,
        urgency: "high",
        urgencyReason: "A large sum of client money is reported as held for several months.",
        missing: ["Advocate's written explanation of the pending clearance"],
        rationale: "The complainant reports that sale proceeds paid into the advocate's account have not been released since the transfer was registered. Supporting documents are listed and the chronology is clear.",
      },
      events: [
        { daysAgo: 20, by: "officer.achieng", type: "assignment", payload: { from: null, to: "@staff:officer.achieng" } },
        { daysAgo: 20, by: "officer.achieng", type: "status_change", payload: { from: "submitted", to: "under_review", note: null } },
        { daysAgo: 18, by: "officer.achieng", type: "note", payload: { text: "Documents look complete. Will write to the advocate for a response." } },
      ],
    },
    purpose: "ACC: complaint under review, high urgency, assigned to Officer Achieng. Try notes, status change, override.",
  },
  {
    key: "akinyi",
    name: "Mary Akinyi",
    phone: "0700000008",
    language: "en",
    title: "Advocate will not release my file",
    caseType: "Family and succession",
    county: "Nairobi",
    court: null,
    stage: "S6",
    advocate: { name: "Caroline M. Njeri", lsk: "DEMO/2016/0675" },
    description:
      "I decided to change advocates in my divorce case. I asked my former advocate in writing to release my file to my new advocate. She says I must first pay an outstanding balance of 25,000 shillings that I dispute. My next court date is in three weeks.",
    summary: {
      facts: [
        said("You asked your former advocate in writing to release your file to your new advocate."),
        said("She requires payment of a disputed balance of 25,000 shillings first."),
        said("Your next court date is in about three weeks."),
      ],
      parties: [said("You (client)"), said("Former advocate Caroline M. Njeri"), said("Your new advocate")],
      key_dates: [said("Next court date in about three weeks")],
      desired_outcome: [said("Your file is released to your new advocate.")],
      current_stage_meaning: "You want to raise a concern about the release of your file.",
      unclear_or_missing: ["Did you receive an itemised bill for the balance?"],
    },
    answers: {
      has_advocate: "yes",
      matter_started: "2026-05-02",
      last_advocate_contact: "@days:15",
      outcome_wanted: "File released.",
      concern_one_sentence: "My former advocate will not release my file until I pay a balance I dispute.",
      amount_paid: 60000,
      has_receipts: "partly",
      raised_in_writing: "yes",
      written_reply: "She said I must pay 25,000 first.",
      proof_documents: ["Letters", "Receipts"],
      outcome_from_acc: "Help me get my file released before my court date.",
    },
    milestones: [
      { ref: "m1", daysAgo: 30, kind: "document", text: "Wrote to my former advocate asking her to release my file to my new advocate." },
      { ref: "m2", daysAgo: 15, kind: "advocate_advice", text: "Reply from my former advocate.", advice: "Pay the outstanding 25,000 balance first, then I will release the file." },
    ],
    complaint: {
      status: "info_requested",
      submittedDaysAgo: 12,
      assignedTo: "officer.mwangi",
      category: "Failure to release client file or documents",
      share: ["m1", "m2"],
      chronology: [
        { daysAgo: 30, fact: "The complainant wrote to the former advocate asking for release of the file.", ref: "m1" },
        { daysAgo: 15, fact: "The former advocate replied that a balance of 25,000 shillings must be paid first.", ref: "m2" },
      ],
      issues: ["Release of the client file to a new advocate pending a disputed balance."],
      documents: ["Letter requesting the file", "Advocate's reply", "Receipts for 60,000 shillings"],
      outcome: "Release of the file to the new advocate before the next court date.",
      missing: ["Itemised fee note from the former advocate"],
      triage: {
        category: "Failure to release client file or documents",
        completeness: 65,
        urgency: "high",
        urgencyReason: "A court date is approaching and the new advocate needs the file.",
        missing: ["Itemised fee note", "Copies of receipts"],
        rationale: "The complainant reports that the former advocate is holding the file pending a disputed balance. A court date is said to be near, so timing may matter.",
      },
      events: [
        { daysAgo: 11, by: "officer.mwangi", type: "assignment", payload: { from: null, to: "@staff:officer.mwangi" } },
        { daysAgo: 11, by: "officer.mwangi", type: "status_change", payload: { from: "submitted", to: "under_review", note: null } },
        { daysAgo: 8, by: "officer.mwangi", type: "status_change", payload: { from: "under_review", to: "info_requested", note: "Please send copies of your receipts and any fee note you received from the former advocate." } },
        { daysAgo: 8, by: "officer.mwangi", type: "info_request", payload: { from: "under_review", to: "info_requested", note: "Please send copies of your receipts and any fee note you received from the former advocate." } },
      ],
    },
    purpose: "Complainant reply flow: log in as Mary, open the complaint, reply to the ACC request; status returns to Under review.",
  },
  {
    key: "njoroge",
    name: "Samuel Njoroge",
    phone: "0700000009",
    language: "en",
    title: "No action on my compensation claim",
    caseType: "Personal injury",
    county: "Nyeri",
    court: null,
    stage: "S6",
    advocate: { name: "Lilian A. Maina", lsk: "DEMO/2014/0544" },
    description: "My advocate took instructions on my road accident compensation claim a year ago and took a fee of 15,000. Nothing was filed.",
    summary: {
      facts: [said("Your advocate took instructions on a road accident claim a year ago and took 15,000 shillings."), said("Nothing has been filed.")],
      parties: [said("You (client)"), said("Advocate Lilian A. Maina")],
      key_dates: [said("About a year ago: instructions given")],
      desired_outcome: [said("The claim is filed or the fee refunded.")],
      current_stage_meaning: "You want to raise a concern about delay.",
      unclear_or_missing: [],
    },
    answers: { has_advocate: "yes", concern_one_sentence: "No action on my claim for a year.", amount_paid: 15000, has_receipts: "yes", raised_in_writing: "yes", proof_documents: ["Receipts", "Letters"], outcome_from_acc: "Filing or refund.", outcome_wanted: "Filing or refund." },
    milestones: [
      { ref: "n1", daysAgo: 400, kind: "payment", text: "Paid 15,000 shillings to the advocate for the accident claim. Receipt given." },
      { ref: "n2", daysAgo: 120, kind: "event", text: "Found out at the court registry that nothing had been filed." },
    ],
    complaint: {
      status: "resolved",
      submittedDaysAgo: 80,
      assignedTo: "officer.achieng",
      category: "Delay or failure to act",
      share: ["n1", "n2"],
      chronology: [
        { daysAgo: 400, fact: "The complainant paid 15,000 shillings for an accident claim.", ref: "n1" },
        { daysAgo: 120, fact: "The complainant states that nothing had been filed.", ref: "n2" },
      ],
      issues: ["No filing within about a year of instructions."],
      documents: ["Receipt for 15,000 shillings"],
      outcome: "Filing of the claim or refund of the fee.",
      missing: [],
      triage: { category: "Delay or failure to act", completeness: 75, urgency: "medium", urgencyReason: "Possible time limits for injury claims.", missing: [], rationale: "The complainant reports no filing a year after instructions were given. A receipt is available." },
      events: [
        { daysAgo: 78, by: "officer.achieng", type: "status_change", payload: { from: "submitted", to: "under_review", note: null } },
        { daysAgo: 40, by: "officer.achieng", type: "status_change", payload: { from: "under_review", to: "resolved", note: "Reconciled: the advocate filed the claim and confirmed in writing. Complainant satisfied." } },
      ],
    },
    purpose: "Resolved complaint for analytics; a supervisor can close it.",
  },
  {
    key: "chebet",
    name: "Lucy Chebet",
    phone: "0700000010",
    language: "en",
    title: "No updates on my land case",
    caseType: "Land",
    county: "Uasin Gishu",
    court: null,
    stage: "S6",
    advocate: REPEAT_ADVOCATE,
    description: "My advocate has not given me any update on my land case for four months and does not answer calls.",
    summary: {
      facts: [said("Your advocate has not given an update on your land case for four months."), said("Calls are not answered.")],
      parties: [said("You (client)"), said("Your advocate, Benson K. Omondi")],
      key_dates: [said("Four months: no update")],
      desired_outcome: [said("A full update and copies of documents filed.")],
      current_stage_meaning: "You want to raise a concern about communication.",
      unclear_or_missing: [],
    },
    answers: { has_advocate: "yes", concern_one_sentence: "No update for four months.", raised_in_writing: "no", proof_documents: ["Messages (SMS, WhatsApp, email)"], outcome_from_acc: "An update and copies of documents.", outcome_wanted: "An update." },
    milestones: [{ ref: "l1", daysAgo: 125, kind: "advocate_advice", text: "Last update from my advocate.", advice: "The case is progressing, I will call you." }],
    complaint: {
      status: "under_review",
      submittedDaysAgo: 45,
      assignedTo: "officer.mwangi",
      category: "Failure to communicate",
      share: ["l1"],
      chronology: [{ daysAgo: 125, fact: "The advocate gave the last update, saying the case was progressing.", ref: "l1" }],
      issues: ["No update for about four months; calls not answered."],
      documents: ["Call log screenshots"],
      outcome: "A full update and copies of documents filed.",
      missing: ["Case number", "Any written request for an update"],
      triage: { category: "Failure to communicate", completeness: 55, urgency: "medium", urgencyReason: "Long silence but no deadline reported.", missing: ["Case number", "Written request to the advocate"], rationale: "The complainant reports no communication for about four months. The case number and a written request are not yet provided." },
      events: [{ daysAgo: 44, by: "officer.mwangi", type: "status_change", payload: { from: "submitted", to: "under_review", note: null } }],
    },
    purpose: "OVERDUE complaint (due date passed). Same advocate LSK as Otieno and Kiprono: shows in the repeat complaints view.",
  },
  {
    key: "odhiambo",
    name: "Peter Odhiambo",
    phone: "0700000011",
    language: "en",
    title: "Fee note much higher than agreed",
    caseType: "Commercial and debt",
    county: "Kisumu",
    court: null,
    stage: "S6",
    advocate: REPEAT_ADVOCATE,
    description: "We agreed a fixed fee of 50,000 for drafting a lease. I received a fee note for 180,000.",
    summary: {
      facts: [said("You agreed a fixed fee of 50,000 shillings for drafting a lease."), said("You received a fee note for 180,000 shillings.")],
      parties: [said("You (client)"), said("Your advocate, Benson K. Omondi")],
      key_dates: [],
      desired_outcome: [said("The fee is reduced to the agreed 50,000.")],
      current_stage_meaning: "You want to raise a concern about fees.",
      unclear_or_missing: ["Was the fixed fee agreed in writing?"],
    },
    answers: { has_advocate: "yes", concern_one_sentence: "Fee note of 180,000 against an agreed 50,000.", amount_paid: 50000, has_receipts: "yes", raised_in_writing: "yes", proof_documents: ["Receipts", "Messages (SMS, WhatsApp, email)"], outcome_from_acc: "Fee reduced to what was agreed.", outcome_wanted: "Fee reduced." },
    milestones: [
      { ref: "p1", daysAgo: 70, kind: "payment", text: "Paid the agreed 50,000 fixed fee for the lease. Receipt given." },
      { ref: "p2", daysAgo: 10, kind: "document", text: "Received a fee note for 180,000 shillings." },
    ],
    complaint: {
      status: "submitted",
      submittedDaysAgo: 2,
      category: "Fees or overcharging",
      share: ["p1", "p2"],
      chronology: [
        { daysAgo: 70, fact: "The complainant paid an agreed fixed fee of 50,000 shillings.", ref: "p1" },
        { daysAgo: 10, fact: "The complainant received a fee note for 180,000 shillings.", ref: "p2" },
      ],
      issues: ["Fee note above the fee the complainant states was agreed."],
      documents: ["Receipt for 50,000", "WhatsApp messages agreeing the fee", "Fee note for 180,000"],
      outcome: "Fee limited to the agreed 50,000 shillings.",
      missing: [],
      triage: { category: "Fees or overcharging", completeness: 80, urgency: "low", urgencyReason: "No deadline or money held reported.", missing: ["Written fee agreement, if any"], rationale: "The complainant reports a fee note well above a fixed fee they state was agreed by message. Supporting documents are listed." },
    },
    purpose: "NEW, UNASSIGNED complaint: officer clicks 'Assign to me', accepts or overrides the triage.",
  },
  {
    key: "nyambura",
    name: "Ruth Nyambura",
    phone: "0700000012",
    language: "en",
    title: "Advocate acted for the other side",
    caseType: "Land",
    county: "Murang'a",
    court: null,
    stage: "S6",
    advocate: { name: "George T. Kamau", lsk: "DEMO/2010/0119" },
    description: "My advocate in a land dispute later appeared for the other party in a related case.",
    summary: {
      facts: [said("Your advocate in a land dispute later appeared for the other party in a related case.")],
      parties: [said("You (former client)"), said("Advocate George T. Kamau")],
      key_dates: [],
      desired_outcome: [said("The matter is looked into.")],
      current_stage_meaning: "You want to raise a concern about a conflict of interest.",
      unclear_or_missing: [],
    },
    answers: { has_advocate: "yes", concern_one_sentence: "My former advocate acted for the other side.", raised_in_writing: "no", proof_documents: ["Court documents"], outcome_from_acc: "Investigation.", outcome_wanted: "Investigation." },
    milestones: [{ ref: "r1", daysAgo: 130, kind: "document", text: "Saw my former advocate's name on court papers for the other party in a related case." }],
    complaint: {
      status: "referred",
      submittedDaysAgo: 110,
      assignedTo: "officer.achieng",
      category: "Conflict of interest",
      share: ["r1"],
      chronology: [{ daysAgo: 130, fact: "The complainant states that the former advocate appeared for the other party in a related case.", ref: "r1" }],
      issues: ["Possible conflict of interest."],
      documents: ["Court documents showing the appearance"],
      outcome: "Investigation of the matter.",
      missing: [],
      triage: {
        category: "Conflict of interest",
        completeness: 70,
        urgency: "medium",
        urgencyReason: "No deadline reported.",
        missing: [],
        rationale: "The complainant reports that a former advocate appeared for the opposing party in a related matter. Court documents are listed.",
        overridden: { to: "Professional misconduct or negligence", reason: "Officer review: broader conduct issue than a single conflict; filed under misconduct for referral.", by: "officer.achieng" },
      },
      events: [
        { daysAgo: 108, by: "officer.achieng", type: "status_change", payload: { from: "submitted", to: "under_review", note: null } },
        { daysAgo: 70, by: "officer.achieng", type: "status_change", payload: { from: "under_review", to: "referred", note: "Referred to the disciplinary body after inquiry." } },
      ],
    },
    purpose: "Referred complaint with an officer override of the AI triage (visible in Activity).",
  },
];
