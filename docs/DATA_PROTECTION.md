# HakiLens and the Data Protection Act, 2019

A one-page note for judges and for the Advocates Complaints Commission (ACC). It says what personal data
HakiLens handles, where it goes, how long it is kept, and what Kenya's Data Protection Act, 2019 (the Act)
requires before real complainants use it. It is our reading of the Act, not legal advice. A lawyer and the
Office of the Data Protection Commissioner (ODPC) should confirm it before launch.

## 1. Where things stand today

**The hackathon demo uses fictional people and cases only.** The free Gemini tier we use for the demo is not
allowed to receive real personal data. Google's terms for free ("unpaid") use say: "Do not submit sensitive,
confidential, or personal information to the Unpaid Services". They also say Google may use what is sent to
improve its products, and human reviewers may read it. So a real ACC deployment has to move to a paid tier or to
another provider under a data processing agreement. That is a configuration change (`AI_BASE_URL`, the key and
the model names), with no code change.

## 2. What data HakiLens handles

| Data | Who gives it | Where it is kept | Who can see it |
|---|---|---|---|
| Name, email, optional phone, language | Complainant at sign-up | Supabase (database) | The complainant; ACC staff once a complaint is submitted |
| Case story, timeline, chat | Complainant | Supabase | The complainant only, until they share items in a complaint |
| Submitted complaint (shared items only) | Complainant | Supabase | ACC staff, every view written to an audit log |
| Email, letter or walk-in notes (officer intake) | ACC officer | Supabase, staff-only table | ACC staff only; kept until a retention date (one year for now, to agree with the ACC) |
| Audio milestones (optional) | Complainant | Not stored; only the confirmed text is kept | The complainant |
| Receipts, slips and other papers added to a complaint | ACC officer | Supabase private storage, opened by links that last 60 seconds | ACC staff only |
| Languages, leave, conflicts of interest and workload limits of officers | ACC supervisor | Supabase | ACC staff only |
| Advocate's response (right of reply) | The advocate, through a private link | Supabase | ACC staff |

Much of this is **sensitive personal data** under section 2 of the Act. A complaint can reveal health, family
details, marital status or property.

## 3. What leaves Kenya, and when

- **AI processing (Google Gemini, servers outside Kenya).** Case text goes to the AI when the user asks for a
  summary, an explanation, a complaint draft, triage or a chat answer, or when an officer runs intake. Before it
  is sent, phone numbers, email addresses and ID numbers are removed (`lib/ai/safety.ts`, `redact`). Names and the
  story itself are sent, because the AI needs them.
- **Papers added by an officer.** The text of a typed PDF has contact details removed before it is sent. A photo cannot be
  treated that way, so it goes to the AI only if the officer ticks a box that says so. Without the tick it is stored
  and the officer types the details.
- **The supervisor's assistant.** It is sent categories, dates, amounts, counties, counts, officers' names and case
  references. It is never sent what complainants wrote, or their names or contacts.
- **Speech to text (Groq, outside Kenya), only if switched on.** The audio is sent to be transcribed and is not
  kept by HakiLens.
- **Text messages (Africa's Talking), only if switched on.** Status texts carry only the complaint reference (no
  details of the complaint). Messages an officer writes (an information request or update to the complainant, or a
  message to the advocate) go with the officer's own words, cut to three SMS parts, so officers should not put
  sensitive details in them. The phone number and text go to the SMS provider. The demo uses its free sandbox, which
  sends no real texts.
- **Email to advocates (Brevo), only if switched on.** The advocate's email address, the officer's message, the
  complaint reference and, if chosen, a reply link go to the email provider. Complainants are never emailed.
- **Receipts and record integrity (migration 0012).** Filing a complaint stores a SHA-256 fingerprint of what was
  filed; each later event stores the fingerprint of the one before. Fingerprints reveal nothing about the content.
  The public check at /verify needs the reference and the receipt code and answers only whether they match and
  whether the record is unchanged. Recorded events and audit entries cannot be edited in place. When someone deletes
  their account, their name and details go, but the random account number inside the frozen history stays, because the
  record could not be checked without it. It no longer leads to a person.
- **Delivery records.** Every staff message is kept per channel in `outbound_messages` (recipient, address, text,
  delivered or not, and why). Only staff can read them; a complainant sees only the messages shown on their own
  complaint page.
- **Hosting.** The app runs on Vercel and the database on Supabase. Both keep data in the regions chosen in their
  settings, which may be outside Kenya.
- **What HakiLens logs about AI calls.** It never stores the text sent to the AI, only a hash of it, plus the AI's
  answer with contacts removed again (`ai_logs`).

## 4. What the Act asks for, and what HakiLens does or still needs

| The Act | What it asks | HakiLens today | Needed before real use |
|---|---|---|---|
| s.18 | The controller (the ACC) registers with the ODPC | Not applicable to a demo | The ACC registers HakiLens processing, or confirms its existing registration covers it |
| s.25, s.30 | A lawful basis, a clear purpose, and only the data needed | Consent at sign-up; contacts removed before AI calls | Confirm the basis for officer intake: those complainants never signed up (likely the ACC's legal duty or public interest under s.30) |
| s.31 | A data protection impact assessment (DPIA) for high-risk processing | Not done | A DPIA, which the ODPC's 2026 cross-border guidance expects for cloud set-ups that transfer data abroad |
| s.39 | Keep data no longer than needed | Users can delete their account and unfiled data; intake originals have a retention date | Agree retention periods with the ACC, and delete or anonymise data when they end |
| s.40 | Right to correct or delete | Delete in Settings; officers can edit intake records | A process for correction requests |
| s.41 | Security by design | HTTPS, encryption at rest, role rules enforced in the database (51 automated tests), audit log | A breach plan: notify the ODPC within 72 hours (s.43) |
| s.48 | Transfers abroad need proof of appropriate safeguards | Free tier: no data processing agreement | A paid AI tier or another provider with a data processing agreement, and transfers documented as Regulation 41(2) of the 2021 Regulations asks |
| s.49 | Sensitive data abroad needs the person's consent and confirmed safeguards | The sign-up box mentions AI processing | Consent that says plainly the text goes to an AI service outside Kenya, plus a notice the officer reads or sends to intake complainants |
| s.50, Reg. 26 | Some processing must happen in Kenya | Not in the listed categories as far as we can tell | Confirm with the ODPC; a Kenyan-hosted AI model is the fallback |

## 5. Why the design helps

HakiLens collects only what a complaint needs and keeps it with the person who gave it until they choose to share
it. It removes contact details before any AI call and never judges an advocate. A staff member, not the AI,
decides every status. Each of these lowers the risk the DPIA will have to weigh.

Sources: the Data Protection Act, 2019 (ODPC copy); the ODPC Guidance Note on Cross-border Data Transfers (2026);
the Gemini API Additional Terms of Service.
