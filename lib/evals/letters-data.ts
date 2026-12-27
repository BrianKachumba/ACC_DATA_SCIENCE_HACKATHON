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
export const HOLDOUT_BANK: PlantBank = DEV_BANK;
export const HOLDOUT_CASES: LetterCaseFile[] = [];
