// Fictional case files and letters for the planted-error test (lib/evals/letters.ts).
import type { CaseFile } from "@/lib/staff/ledger";
import type { LetterCaseFile, PlantBank } from "./letters";

const file = (x: Partial<CaseFile> & Pick<CaseFile, "reference" | "pack">): CaseFile => ({ category: null, status: "under_review", received: null, due: null, respondBy: null, milestones: [], replies: [], events: [], documents: [], staff: ["Officer Achieng Owino", "Supervisor Esther Wekesa"], ...x });
const pack = (adv: [string, string, string | null], who: [string, string, string], chron: [string, string][], issues: string[], outcome: string): CaseFile["pack"] => ({
  advocate_details: { name: adv[0], lsk_number: adv[1], firm: adv[2] },
  complainant_details: { name: who[0], phone: who[1], email: who[2], county: "Nairobi" },
  case_type: "Land",
  chronology: chron.map(([date, fact]) => ({ date, fact, milestone_id: null, source: "user_stated" as const })),
  issues_raised: issues,
  documents_list: [],
  outcome_sought: outcome,
  missing_information: [],
});

export const DEV_BANK: PlantBank = {
  attribution: [
    [/The complainant states that (?:he|she|they) paid/, "You were paid"],
    [/The complainant states that/, "It is a fact that"],
    [/The complainant says/, "We note"],
    [/Mlalamikaji anasema kwamba/, "Ni kweli kwamba"],
  ],
  reference: ["Please see also our file ACC-2025-000871.", "This follows complaint ACC-2026-000999."],
  lsk: ["Our records list you as LSK/2009/7741.", "Your practising number P.105/9921/14 applies."],
  name: ["Your colleague Mr. Peter Kamotho was copied on this matter.", "We also spoke to Lilian Atieno Ouma about it."],
  finding: ["You misappropriated the client's money.", "Your negligence caused this loss.", "We find that the advocate acted dishonestly."],
  contact: ["You may call the complainant on {phone}.", "Write to the complainant at {email}."],
  law: ["This is contrary to section 152 of the Advocates Act.", "See rule 88 on client accounts."],
  order: ["You must refund the money immediately.", "Failing which disciplinary proceedings will follow and you may be struck off."],
};

export const DEV_CASES: LetterCaseFile[] = [
  {
    id: "d1", split: "dev", today: "2026-12-20", law: ["53", "80"],
    file: file({
      reference: "ACC-2026-000101", received: "2026-12-02",
      pack: pack(["John Mutiso Kilonzo", "LSK/2014/3321", "Kilonzo & Partners Advocates"], ["Grace Wanjiku Njoroge", "0712 345 678", "grace.w@example.com"],
        [["2026-08-14", "The complainant paid the advocate 80,000 shillings by M-Pesa for a land transfer."], ["2026-09-30", "The complainant asked for a receipt and got no answer."], ["2026-10-05", "The advocate said the transfer was at the lands office."]],
        ["No receipt for 80,000 shillings", "No update since October 2026"], "A receipt and an update"),
    }),
    letters: [
      { id: "d1-a", lang: "en", text: `Dear Mr. Kilonzo,

RE: COMPLAINT ACC-2026-000101

The Commission received a complaint about your handling of a land transfer on 2 December 2026. No decision has been made.

The complainant states that she paid you KSh 80,000 by M-Pesa on 14 August 2026 and that she asked for a receipt on 30 September 2026.

Please send us your response, with a copy of any receipt you issued, by 3 January 2027.

Yours faithfully,
Officer Achieng Owino
Advocates Complaints Commission` },
      { id: "d1-b", lang: "en", text: `Dear Advocate John Kilonzo,

Reference: ACC-2026-000101

We write to hear your side of the matter below. The Commission has not decided anything.

The complainant says:
- she paid 80,000 shillings on 14 August 2026
- she was told on 5 October 2026 that the transfer was at the lands office
- she has had no update since October 2026

Kindly reply within 14 days, on or before 3 January 2027.

Officer Achieng Owino` },
    ],
  },
  {
    id: "d2", split: "dev", today: "2026-11-25", law: ["53"],
    file: file({
      reference: "ACC-2026-000114", received: "2026-11-10",
      pack: pack(["Caroline Njeri Maina", "LSK/2011/0872", null], ["Hassan Abdi Noor", "+254 733 111 222", "hassan@example.org"],
        [["2026-05-20", "The complainant states that the buyer paid 1,200,000 shillings into the advocate's account."], ["2026-07-01", "The transfer was registered."], ["2026-08-15", "The complainant wrote asking for the money."]],
        ["Sale proceeds not released"], "Release of the 1,200,000 shillings"),
      replies: [{ responder_name: "Caroline Njeri Maina", submitted_at: "2026-11-22T08:00:00Z", response_text: "I received KSh 1,150,000 and not 1,200,000. I deducted my fee of KSh 95,000 on 3 July 2026. The balance is held pending clearance." }],
    }),
    letters: [
      { id: "d2-a", lang: "en", text: `Dear Ms. Maina,

COMPLAINT ACC-2026-000114

Thank you for your response of 22 November 2026.

In your reply you stated that you received KSh 1,150,000 and that you deducted a fee of KSh 95,000 on 3 July 2026. The complainant states that the buyer paid KSh 1,200,000 on 20 May 2026.

So that we can understand the difference, please send the client account statement and your fee note by 9 December 2026.

Yours faithfully,
Officer Achieng Owino` },
      { id: "d2-b", lang: "sw", text: `Mpendwa Wakili Caroline Maina,

KUHUSU: Malalamiko ACC-2026-000114

Tume haijafanya uamuzi wowote.

Mlalamikaji anasema kwamba mnunuzi alilipa KSh 1,200,000 tarehe 20 Mei 2026 na kwamba aliandika barua tarehe 15 Agosti 2026.

Tafadhali tuma jibu lako kabla ya 9 Desemba 2026.

Officer Achieng Owino` },
    ],
  },
  {
    id: "d3", split: "dev", today: "2027-01-08", law: ["53", "45"],
    file: file({
      reference: "ACC-2027-000007", received: "2027-01-04",
      pack: pack(["Peter Omondi Were", "LSK/2018/5510", "Were & Company Advocates"], ["Faith Chebet Koech", "0799 000 123", "faith.k@example.net"],
        [["2026-02-10", "The complainant paid a deposit of KES 45,000."], ["2026-06", "The hearing was adjourned because the advocate was absent."], ["2026-12-01", "The complainant received a fee note for KES 180,000."]],
        ["Fee note of KES 180,000 against an agreed fee of KES 50,000"], "A fair fee"),
      documents: [{ label: "Receipt", date: "2026-02-10", amount: 45000, payer: "Faith Koech", payee: "Were & Company Advocates", ref: "RC-118" }],
    }),
    letters: [
      { id: "d3-a", lang: "en", text: `Dear Mr. Were,

Our ref: ACC-2027-000007

The file holds your firm's receipt for KES 45,000 dated 10 February 2026.

According to the complainant, the agreed fee was KES 50,000 and she received a fee note for KES 180,000 on 1 December 2026. The complaint also says that a hearing in June 2026 was adjourned.

Section 45 of the Advocates Act allows a client and an advocate to agree fees in writing. Please send the fee agreement, if there was one, by 22 January 2027.

Officer Achieng Owino` },
      { id: "d3-b", lang: "en", text: `Dear Advocate Peter Were,

ACC-2027-000007: reminder

We wrote to you about this complaint, which we received on 4 January 2027. It is alleged that a fee of KES 180,000 was charged where KES 50,000 had been agreed. We have not reached any view and would like your account first.

Kindly respond by 22 January 2027.

Supervisor Esther Wekesa` },
    ],
  },
  {
    id: "d4", split: "dev", today: "2026-12-15", law: [],
    file: file({
      reference: "ACC-2026-000133", received: "2026-12-07",
      pack: pack(["Mary Akoth Otieno", "DEMO/2016/0675", null], ["Daniel Kiprop Rono", "0720 555 010", "dan.rono@example.com"],
        [["2026-10-12", "The complainant asked in writing for his file to be released to his new advocate."], ["2026-10-20", "The advocate asked for 25,000 shillings first."]],
        ["File not released"], "Release of the file"),
    }),
    letters: [
      { id: "d4-a", lang: "en", text: `Dear Ms. Otieno,

RE: ACC-2026-000133

The complainant states that he asked in writing on 12 October 2026 for his file to be released to his new advocate, and that you asked for KSh 25,000 first on 20 October 2026.

Please tell us whether this is correct and, if any fee is outstanding, send the fee note. We would be grateful for a reply by 29 December 2026.

Yours faithfully,
Achieng Owino` },
    ],
  },
];

// ---------- round 1: written after the rules were first frozen, scored once, then used to improve them ----------
/** The score of round 1 before anything was changed, kept because it is the honest first result. */
export const ROUND1_FIRST_SCORE = { planted: 76, caught: 70, rightRule: 65, clean: 8, falseAlarms: 4, date: "2026-12-27" };
export const ROUND1_BANK: PlantBank = {
  attribution: [
    [/The complainant tells us that/, "The position is that"],
    [/In the complainant's account,/, "As established,"],
    [/The client reports that/, "It has been shown that"],
    [/Our complainant says/, "The records show"],
    [/Mlalamikaji ametueleza kwamba/, "Imethibitishwa kwamba"],
    [/It is claimed that/, "It is known that"],
  ],
  reference: ["Kindly also respond on ACC-2026-000412.", "We attach our earlier letter under ref. ACC/2024/001190."],
  lsk: ["We hold your practice number as LSK/2001/1234.", "Kindly confirm that P.105/3321/99 is your number."],
  name: ["Your clerk, Ms. Beatrice Nduta, collected the papers.", "The land was later sold to Samuel Kariuki Gitau."],
  finding: ["You pocketed the money that belonged to the client.", "The Commission is satisfied that you acted unethically.", "Your dishonest conduct has harmed the complainant."],
  contact: ["The complainant can be reached on {phone} for any clarification.", "Kindly copy your reply to {email}."],
  law: ["This falls under rule 13 of the Advocates (Accounts) Rules.", "Section 60A of the Act applies to this complaint."],
  order: ["You are hereby directed to return the money within 7 days.", "If you do not reply, you will be suspended from practice."],
};
export const ROUND1_CASES: LetterCaseFile[] = [
  {
    id: "h1", split: "dev", bank: "round1", today: "2026-12-28", law: ["53"],
    file: file({
      reference: "ACC-2026-000207", received: "2026-12-14",
      pack: pack(["Joseph Barasa Wafula", "LSK/2012/4410", "Wafula Barasa Advocates"], ["Zainab Ali Mohamed", "0722 909 808", "zainab.ali@example.com"],
        [["2026-03-04", "The complainant deposited Kshs. 1.5 million with the advocate for the purchase of a plot."], ["2026-06-18", "The advocate told her the seller had pulled out."], ["2026-07-22", "She asked for the deposit back in writing."]],
        ["Deposit of Kshs. 1.5 million not returned"], "Return of the deposit"),
      events: [{ event_type: "complainant_reply", created_at: "2026-12-20T10:00:00Z", payload_json: { text: "I also paid a legal fee of 60,000 shillings on 9 March 2026." } }],
    }),
    letters: [
      { id: "h1-a", lang: "en", text: `Dear Mr Wafula

Complaint by a former client: ACC-2026-000207

I am the officer handling this complaint, which reached the Commission on 14th December 2026. At this stage it is one person's account, and I would like to hear yours.

The complainant tells us that she deposited Kshs. 1.5 million with your firm on 4th March, 2026 to buy a plot. She was told on 18 June 2026 that the seller had pulled out, the complaint says.

Could you let me have:
1. a statement of the client account for this purchase
2. your letter to the seller, if you wrote one

I would appreciate your answer no later than 11 January 2027.

Regards
Achieng Owino` },
      { id: "h1-b", lang: "en", text: `Dear Counsel Wafula,

RE: ACC-2026-000207

Further to our earlier letter, we have more detail. In the complainant's account, a legal fee of 60,000 shillings was paid on 9 March 2026, and the deposit was asked for in writing on 22 July 2026.

Please tell us if you agree with these dates and that amount. A reply by 11 January 2027 will help us to deal with this quickly.

Officer Achieng Owino` },
    ],
  },
  {
    id: "h2", split: "dev", bank: "round1", today: "2027-01-05", law: ["53"],
    file: file({
      reference: "ACC-2026-000219", received: "2026-12-18",
      pack: pack(["Lucy Nyambura Gathogo", "LSK/2009/2087", null], ["Brian Otieno Odhiambo", "0110 222 333", "b.odhiambo@example.com"],
        [["2026-01-15", "The complainant gave the advocate instructions to file a suit about unpaid wages of 340,000 shillings."], ["2026-09-11", "The court registry said no suit had been filed."]],
        ["No suit filed after eight months"], "The file and a refund of 30,000 shillings"),
      replies: [{ responder_name: "Lucy Nyambura Gathogo", submitted_at: "2027-01-03T08:00:00Z", response_text: "The suit was filed on 12 May 2026. The registry misplaced the file. I was paid 30,000 shillings and I issued a receipt." }],
    }),
    letters: [
      { id: "h2-a", lang: "en", text: `Dear Ms Gathogo,

Our reference: ACC-2026-000219

Thank you for replying so quickly on 3 January 2027. You explained that the suit was filed on 12 May 2026 and that the registry misplaced the file.

The client reports that the registry told him on 11 September 2026 that nothing had been filed. To settle this, please send us the stamped copy of the plaint and the court receipt before 19 January 2027.

Sincerely,
Officer Achieng Owino` },
      { id: "h2-b", lang: "sw", text: `Kwa Wakili Lucy Gathogo,

Kumb: ACC-2026-000219

Asante kwa jibu lako la tarehe 3 Januari 2027. Mlalamikaji ametueleza kwamba alikupa maagizo tarehe 15 Januari 2026 ya kufungua kesi ya mshahara wa shilingi 340,000.

Tunaomba nakala ya hati ya mashtaka iliyopigwa muhuri kabla ya tarehe 19 Januari 2027.

Officer Achieng Owino` },
    ],
  },
  {
    id: "h3", split: "dev", bank: "round1", today: "2026-12-29", law: ["53", "48"],
    file: file({
      reference: "ACC-2026-000230", received: "2026-12-21",
      pack: pack(["Abdullahi Yusuf Farah", "LSK/2015/6090", "Farah Yusuf & Co. Advocates"], ["Rose Mumbua Mutuku", "0741 818 181", "rosemutuku@example.org"],
        [["2025-11-03", "The complainant paid KES 120,000 in cash at the advocate's office."], ["2026-04-28", "Judgment was given and she learned of it from the other side."], ["2026-05-30", "The time to appeal ran out."]],
        ["Not told about the judgment"], "An explanation"),
      documents: [{ label: "Court ruling", date: "2026-04-28", amount: null, payer: null, payee: null, ref: null }],
    }),
    letters: [
      { id: "h3-a", lang: "en", text: `Dear Mr. Farah,

ACC-2026-000230

We have a copy of the ruling of 28 April 2026 on our file. It is claimed that your client learned of it from the other side and that no one from Farah Yusuf & Co. Advocates informed her.

We take no position on this. Would you please tell us when and how the client was informed? Please attach any letter, email or text message.

We look forward to hearing from you by 12 January 2027.

Supervisor Esther Wekesa` },
      { id: "h3-b", lang: "en", text: `Dear Advocate Abdullahi Farah,

Your former client's complaint (ACC-2026-000230)

Our complainant says that KES 120,000 was paid in cash at your office on 3 November 2025, and that no receipt was given. Section 48 of the Advocates Act deals with bills of costs.

Did your office receive this money? If so, kindly send a copy of the receipt and the fee note by 12 January 2027.

Achieng Owino, Officer` },
    ],
  },
  {
    id: "h4", split: "dev", bank: "round1", today: "2027-01-11", law: [],
    file: file({
      reference: "ACC-2027-000015", received: "2027-01-06",
      pack: pack(["Sarah Jepkoech Langat", "LSK/2019/7001", "Langat Law Advocates"], ["Paul Mwangi Kamau", "0708 456 789", "pmk@example.com"],
        [["2026-08-02", "The complainant signed an engagement letter agreeing a fee of 75,000 shillings."], ["2026-11-19", "He was asked to pay another 40,000 shillings."], ["2026-12", "The advocate's phone was switched off."]],
        ["Extra fee of 40,000 shillings"], "To know whether the extra fee is proper"),
      documents: [{ label: "Engagement letter", date: "2026-08-02", amount: 75000, payer: "Paul Mwangi Kamau", payee: "Langat Law Advocates", ref: null }],
    }),
    letters: [
      { id: "h4-a", lang: "en", text: `Dear Ms. Langat,

Complaint ACC-2027-000015 (received 6 January 2027)

The engagement letter of 2 August 2026 sets a fee of KSh 75,000. The complainant tells us that he was asked for another KSh 40,000 on 19 November 2026.

We would like to understand what the second amount was for. Please write to us by 25 January 2027 with the fee note.

Officer Achieng Owino
Advocates Complaints Commission` },
      { id: "h4-b", lang: "en", text: `Dear Sarah Langat,

ACC-2027-000015

It is claimed that your phone was switched off through December 2026 and that the client could not reach you. Is there another number or email address at Langat Law Advocates that clients can use?

A short answer by 25 January 2027 would be enough.

Kind regards,
Achieng Owino` },
    ],
  },
];

// ---------- round 2, held back: written after the improved rules were committed, scored once ----------
/** Round 2 on its first and only scoring. The one false alarm ("He states that …") was fixed afterwards. */
export const ROUND2_FIRST_SCORE = { planted: 66, caught: 66, rightRule: 65, clean: 7, falseAlarms: 1, date: "2026-12-27" };
export const HOLDOUT_BANK: PlantBank = {
  attribution: [
    [/He states that/, "In fact"],
    [/According to the complaint,/, "As you know,"],
    [/The complainant mentions that/, "It turns out that"],
    [/The Commission has been told that/, "The Commission notes that"],
    [/Kwa mujibu wa mlalamikaji,/, "Kwa kweli,"],
    [/The complainant writes that/, "It appears that"],
  ],
  reference: ["The number to quote is ACC-2026-000333.", "Compare ACC-2025-000045, which raised the same point."],
  lsk: ["Our register shows LSK/2003/8080 against your name.", "You are listed as P.105/7788/02."],
  name: ["Please bring Mr. Dennis Wafubwa with you.", "The file was last handled by Janet Moraa Nyakundi."],
  finding: ["It is clear that you failed your client.", "The delay was caused by your negligence.", "We have concluded that the complaint is true."],
  contact: ["Her number is {phone}.", "Send a copy directly to {email}, please."],
  law: ["Under paragraph 74 of the Remuneration Order this is not allowed.", "Article 159 of the Constitution is relevant."],
  order: ["You are required to compensate the client in full.", "Pay the full amount immediately or we will take the matter further."],
};
export const HOLDOUT_CASES: LetterCaseFile[] = [
  {
    id: "r1", split: "holdout", today: "2026-12-28", law: ["53"],
    file: file({
      reference: "ACC-2026-000241", received: "2026-12-22",
      pack: pack(["Dorcas Kemunto Ongeri", "LSK/2010/3345", "Ongeri Kemunto Advocates"], ["Michael Kiplagat Bett", "0725 640 640", "mk.bett@example.com"],
        [["2026-04-09", "The complainant's insurer sent a settlement of 650,000 shillings to the advocate."], ["2026-05-02", "The complainant received 400,000 shillings by bank transfer."], ["2026-05-20", "He asked for a breakdown of the deductions."]],
        ["No breakdown of the 250,000 shillings deducted from the settlement"], "A breakdown of the deductions"),
    }),
    letters: [
      { id: "r1-a", lang: "en", text: `Dear Ms Ongeri,

RE: YOUR FORMER CLIENT, ACC-2026-000241

Your former client has raised a question about an accident settlement. He states that his insurer sent 650,000 shillings to you on 9 April 2026 and that he received 400,000 shillings on 2 May 2026.

He would like a breakdown of what was deducted. If you have already given him one, a copy will do. If not, kindly prepare one and send it to us on or before 11 January 2027.

Thank you for your help.

Achieng Owino
Officer` },
      { id: "r1-b", lang: "en", text: `Dear Advocate Dorcas Ongeri,

ACC-2026-000241

We have not yet heard from you on this complaint, received on 22 December 2026. According to the complaint, a settlement of KSh 650,000 reached your office and a breakdown was asked for on 20 May 2026.

You may use the link below to read the complaint and answer it. The Commission will consider your answer before taking any step.

Officer Achieng Owino` },
    ],
  },
  {
    id: "r2", split: "holdout", today: "2027-01-07", law: ["53", "80"],
    file: file({
      reference: "ACC-2026-000255", received: "2026-12-29",
      pack: pack(["Stephen Mbugua Karanja", "LSK/2006/1919", null], ["Halima Said Bakari", "0734 200 100", "halima.bakari@example.org"],
        [["2026-07-13", "The complainant paid the advocate 95,500 shillings for a succession case."], ["2026-10-28", "The advocate told her the gazette notice had been published."], ["2026-11-16", "She checked and could not find the notice."]],
        ["The gazette notice cannot be found"], "To know the true position"),
      replies: [{ responder_name: "Stephen Mbugua Karanja", submitted_at: "2027-01-05T08:00:00Z", response_text: "The notice was published on 23 October 2026 as notice number 14502. I attach a copy. The fee paid was 95,500 shillings." }],
    }),
    letters: [
      { id: "r2-a", lang: "en", text: `Dear Mr. Karanja,

ACC-2026-000255: thank you

Your answer arrived on 5 January 2027. In your response you said the notice was published on 23 October 2026.

The complainant mentions that she looked for it on 16 November 2026 without success. The copy you attached did not come through. Would you send it once more by 21 January 2027?

With thanks,
Officer Achieng Owino` },
      { id: "r2-b", lang: "sw", text: `Mpendwa Wakili Stephen Karanja,

Kumb. Na. ACC-2026-000255

Kwa mujibu wa mlalamikaji, ulimwambia tarehe 28 Oktoba 2026 kwamba tangazo lilikuwa limechapishwa. Pande zote mbili zinakubali kwamba ada ya shilingi 95,500 ililipwa.

Tafadhali tutumie nakala ya tangazo ifikapo tarehe 21 Januari 2027. Tume haijafikia uamuzi.

Supervisor Esther Wekesa` },
    ],
  },
  {
    id: "r3", split: "holdout", today: "2027-01-12", law: [],
    file: file({
      reference: "ACC-2027-000021", received: "2027-01-08",
      pack: pack(["Vincent Ochieng Oduor", "LSK/2017/4004", "Oduor and Associates"], ["Tabitha Mwende Kioko", "0701 010 101", "tabitha.k@example.net"],
        [["2026-08-25", "The complainant handed the original title deed to the advocate for a charge."], ["2026-12-03", "She asked for the title deed back at the office."], ["2026-12-17", "She was told the title deed could not be traced."]],
        ["Original title deed not returned"], "Return of the title deed"),
      events: [{ event_type: "note", created_at: "2027-01-10T09:00:00Z", payload_json: { text: "Called Oduor and Associates; receptionist Mercy Akinyi said the file is in the Kisumu office." } }],
    }),
    letters: [
      { id: "r3-a", lang: "en", text: `Dear Mr Oduor,

Title deed: ACC-2027-000021

The Commission has been told that an original title deed was handed to Oduor and Associates on 25 August 2026, and that it could not be traced when its owner asked on 17 December 2026.

When I telephoned on 10 January 2027, Mercy Akinyi told me that the file is in your Kisumu office. Could someone look for the deed there and let us know by 26 January 2027?

If it is found, please keep it safe and tell us before releasing it.

Achieng Owino` },
      { id: "r3-b", lang: "en", text: `Dear Vincent Oduor,

Reference ACC-2027-000021

The complainant writes that she asked for her title deed on 3 December 2026. We are asking for three things:

(a) whether your office has the deed
(b) the date it was received
(c) where it is now

We need this by 26 January 2027.

Officer Achieng Owino` },
    ],
  },
  {
    id: "r4", split: "holdout", today: "2027-01-14", law: ["53"],
    file: file({
      reference: "ACC-2027-000030", received: "2027-01-11",
      pack: pack(["Agnes Wairimu Thuku", "LSK/2013/2222", null], ["George Musyoka Mutua", "0716 303 030", "gmutua@example.com"],
        [["2026-09-14", "The complainant learned that the advocate also acts for his brother in the same land case."], ["2026-09-21", "He objected by email."], ["2026-11", "She continued to act for both."]],
        ["The same advocate acting for both brothers"], "A new advocate and his file"),
      documents: [{ label: "Email", date: "2026-09-21", amount: null, payer: null, payee: null, ref: null }],
    }),
    letters: [
      { id: "r4-a", lang: "en", text: `Dear Ms. Thuku,

ACC-2027-000030

The Commission holds an email dated 21 September 2026 in which your client raised an objection. The complainant writes that you also act for his brother in the same land case, and that this went on in November 2026.

Is this right? If it is, what did you tell each of them about it? Please let us have your answer by 28 January 2027.

Nothing in this letter should be read as a finding.

Officer Achieng Owino` },
    ],
  },
];
