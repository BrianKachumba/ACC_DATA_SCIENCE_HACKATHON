# Setup and data guide

Everything HakiLens can use beyond the basic setup, step by step: text messages, email, voice notes, more law, and
the checks only a person can do. Each part stands alone, so do them in any order. Tick them off as you go.

| Part | What you get | Time | Cost |
|---|---|---|---|
| [1. Tests that can run now](#1-tests-that-can-run-now) | More numbers on `/evals` | 5 minutes of your time | Free |
| [2. Text messages](#2-text-messages-africas-talking) | Complainants get a text when their complaint moves | 20 minutes | Free sandbox |
| [3. Email](#3-email-brevo) | The advocate gets the ACC's message and a private reply link | 20 minutes | Free, 300 a day |
| [4. Voice notes](#4-voice-notes-groq) | A complainant can speak instead of typing | 5 minutes | Free |
| [5. More law](#5-more-law-for-the-ai) | Answers about hearings, mediation and rights, with sources | 1 hour | Free |
| [6. Check the AI judge by hand](#6-check-the-ai-judge-by-hand) | Proof that the judge agrees with a person | 1 hour | Free |
| [7. Real Tribunal decisions](#7-real-tribunal-decisions) | A test on data nobody here wrote | 4 to 6 hours | Free |
| [8. Real people](#8-real-people) | A usability score and quotes | 30 minutes a person | Free |

**Two places for every key.** A key goes in `.env.local` (for your computer) and in Vercel (for the live site):
Vercel → the project → **Settings → Environment Variables → Add**. After adding keys, go to **Deployments → ⋯ on the
top row → Redeploy**, because Vercel only reads new keys on a new deployment. Never put a key in a commit, a chat or
a screenshot.

---

## 1. Tests that can run now

The AI judge has a small daily limit. These tests do not use the judge, so they run while you wait for it.

- [ ] Sentence embeddings, made on your own computer (downloads about 120 MB once):
  ```bash
  npm install --no-save @huggingface/transformers
  npm run evals:embed
  npm run evals:offline
  ```
- [ ] Officer intake and the AI's distress check (about 54 Gemini calls):
  ```bash
  npm run evals -- --phases intake,distress
  ```
- [ ] The officer tools and the supervisor's assistant, practice questions only:
  ```bash
  npm run evals:staff-ai -- --split dev
  ```
- [ ] Save the results:
  ```bash
  git add evals/results.json evals/staff-tools.json evals/triage-embeddings.json
  git commit -m "Evaluation progress: intake, distress, officer tools, embeddings"
  git push origin main
  ```

If one stops at a daily limit, run the same command again the next day. Finished items are kept.
**Wait until part 5 is finished before you run `generative`, `attacks` or `triage`**: they read the law library, so new law means
running them again.

---

## 2. Text messages (Africa's Talking)

The sandbox is free and needs no credit. Its texts appear in a phone simulator in your browser, never on a real phone.

### Get the key
- [ ] 1. Go to https://account.africastalking.com and create an account. Confirm your email.
- [ ] 2. On the dashboard, open the **Sandbox** app (an orange *Go To Sandbox App* button).
- [ ] 3. In the menu on the left: **Settings → API Key**. Enter your account password and press **Generate**.
- [ ] 4. Copy the key straight away: it is shown once. A new key can take a few minutes to start working.

The key must be made **inside the sandbox app**. A key from another app gives an "HTTP 401" error with the username `sandbox`.

### Open the phone
- [ ] 5. In the sandbox menu, press **Launch Simulator** (or open https://simulator.africastalking.com).
- [ ] 6. Enter **+254700000002** and connect. This is Otieno's number in the demo data. Open the **SMS** app on the simulated phone.
- [ ] 7. Open a second simulator tab with **+254700000099**. This plays the advocate.

Keep both tabs open, because a text may not show if its phone is not connected when it is sent.

### Test it
- [ ] 8. Add to `.env.local`:
  ```
  AT_USERNAME=sandbox
  AT_API_KEY=paste-your-key
  ```
- [ ] 9. Run this. It should say `✓ SMS sent`, and the text should appear on Otieno's phone:
  ```bash
  npm run check:messages -- --phone 0700000002
  ```
- [ ] 10. Add the same two names in Vercel and redeploy.
- [ ] 11. On the live site, log in as `otieno.demo@example.com` and submit his complaint. The simulator shows *"HakiLens: The ACC
  has received your complaint…"*. Then log in as Officer Achieng and take it into review: a second text arrives.

Leave `AT_SENDER_ID` out in the sandbox. Real texts need a live app, paid credit and a registered sender name. The demo
does not need them.

---

## 3. Email (Brevo)

### Get the key
- [ ] 1. Go to https://www.brevo.com and create a free account. Confirm your email and finish the short profile.
- [ ] 2. Verify the address HakiLens will send from: account menu (top right) → **Settings → Senders, Domains & Dedicated IPs →
  Senders → Add a sender**. Use an inbox you can open, then confirm with the code or link Brevo sends.
- [ ] 3. Make the key: **Settings → SMTP & API → API Keys → Generate a new API key**. Name it `HakiLens` and copy it: it is shown once.
  Choose an **API key** (starts with `xkeysib-`), not an SMTP key.
- [ ] 4. **Settings → Security → Authorized IPs → Deactivate blocking** for API keys. Vercel sends from many changing addresses, and Brevo
  can start refusing ones it does not know. If you skip this, email can work today and stop on the day of the demo.

### Test it
- [ ] 5. Add to `.env.local`:
  ```
  BREVO_API_KEY=paste-your-key
  EMAIL_FROM=the-address-you-verified@example.com
  EMAIL_FROM_NAME=Advocates Complaints Commission (HakiLens demo)
  ```
- [ ] 6. Run this with your own address. It should say `✓ Email accepted`:
  ```bash
  npm run check:messages -- --email you@example.com
  ```
- [ ] 7. Look in the inbox, then in **Spam**. With a Gmail address as the sender, Brevo may show a different "from" address and the
  message may go to Spam. Mark it *Not spam* before the demo. A domain of your own avoids this.
- [ ] 8. Add the same three names in Vercel and redeploy.
- [ ] 9. On the live site, as Officer Achieng: open Otieno's complaint → **Messages → To the advocate** → mobile `0700000099`, your own
  email → tick the secure link → **Send**. The email has a *Respond* link. Open it in a private window and send a reply: it appears under
  **Advocate reply**.

Only ever send to your own addresses and the simulator. The people in the demo are invented.

---

## 4. Voice notes (Groq)

A complainant can record an update instead of typing. They read and correct the text before it is saved.

- [ ] 1. Use the Groq key you already have for the judge. Add to `.env.local` and to Vercel, then redeploy:
  ```
  TRANSCRIPTION_BASE_URL=https://api.groq.com/openai/v1
  TRANSCRIPTION_API_KEY=your-groq-key
  TRANSCRIPTION_MODEL=whisper-large-v3
  ```
- [ ] 2. As Wanjiru, open her case → add an entry → choose audio. Try one clip in English and one in Kiswahili.

---

## 5. More law for the AI

HakiLens may only state law it can cite. Today it holds 261 sections, all about advocates, their fees and the ACC. So when someone asks
about mediation, an adjournment or a hearing, it has no source. In the first practice test, many weak answers had this cause.

### Step 1. Download the official texts
On each Kenya Law page press **Download PDF**. Keep the files in one folder outside the project, for example `~/Downloads/hakilens/law/`.

- [ ] **Civil Procedure Rules, 2010**: adjournments, mediation, hearings, change of advocate.
  https://new.kenyalaw.org/akn/ke/act/ln/2010/151/eng@2022-12-31
- [ ] **Civil Procedure Act (Cap. 21)**: costs, appeals, the aim of a fair and quick hearing.
  https://new.kenyalaw.org/akn/ke/act/1924/3/eng@2022-12-31
- [ ] **Constitution of Kenya**: only Articles 47, 48, 50 and 159 will be used. It is linked at the top of
  https://new.kenyalaw.org/legislation/
- [ ] **The ACC's own words**, to replace our summary in `kb/acc-how-to-complain.md`:
  - Help Form (English): https://acc.go.ke/sites/default/files/downloads/HELP-FORM-ENGLISH-1.pdf
  - Help Form (Kiswahili): from https://acc.go.ke
  - Legal Watch newsletter, April 2024: https://acc.go.ke/sites/default/files/downloads/English%20Legal%20Watch%20-%20April%202024.pdf
  - The service charter, if the site or the ACC office has one

If a page says there is a newer version, take the newer one.

**Not yet:** the Law of Succession Act and the Employment Act. Some test questions check that HakiLens admits when it has no
source, and adding those laws now would make the tests wrong. They can come after the final.

### Step 2. Find these answers in the ACC's documents
- [ ] What can the ACC **not** handle? ACC material says that cases purely about negligence are outside its work, but our first
  category is "Professional misconduct or negligence". Copy the exact sentence and where it is.
- [ ] What happens after a complaint is received, in what order, and how long does each step take?
- [ ] Which papers must come with the Help Form?
- [ ] The current email, phone, office and Huduma Centre details.

### Step 3. Convert and check
```bash
python3 -I scripts/kenyalaw-pdf-to-kb.py ~/Downloads/hakilens/law/FILE.pdf kb/civil-procedure-act.md --style act --title "Civil Procedure Act (Cap. 21)"
```
The Civil Procedure Rules are arranged in Orders, which this script does not handle yet, and only the useful parts of the Act and the
Constitution should go in. Whoever does this must compare the result with the PDF: **the text must be exact**.

### Step 4. Load it
```bash
npm test
npm run ingest -- kb/civil-procedure-act.md
```
Then run the retrieval test again. The runner sees that the library changed and redoes only what depends on it:
```bash
npm run evals -- --phases retrieval
```
If finding the advocates' law gets clearly worse, take the new file out again.

---

## 6. Check the AI judge by hand

An AI marks the citations. This shows how often a person agrees with it. A law student is a better labeller than the
developer.

- [ ] 1. Open `evals/labels/citation-pairs.csv` in LibreOffice or Google Sheets (50 rows).
- [ ] 2. For each row read `sentence`, then `source_text`. In `human_label` write exactly one of:
  - `supported`: the source says it
  - `partial`: the source says part of it
  - `not_supported`: the source does not say it
- [ ] 3. Write the name or role of the person in `labelled_by`. Do not look at the judge's answers first.
- [ ] 4. Save it as CSV in the same place, then:
  ```bash
  npm run evals:labels -- import
  ```
- [ ] 5. Do the same for the complaint categories:
  ```bash
  npm run evals:triage-labels -- export
  ```
  Fill in `human_category` in the file it names, then run `npm run evals:triage-labels -- import`.

---

## 7. Real Tribunal decisions

The strongest evidence for a data science jury, because nobody here wrote the data. Follow [FIELD_STUDY.md](FIELD_STUDY.md): download
about 40 decisions, label them before looking at any answer, then run one command. Even 20 is worth doing.

---

## 8. Real people

- [ ] **Try it with 5 to 8 people**, 30 minutes each, at least one who prefers Kiswahili. Follow [USER_STUDY.md](USER_STUDY.md).
- [ ] **Ask that person to read the Kiswahili** on the home page, a complaint page and the text messages, and mark anything unnatural.
- [ ] **Talk to one ACC officer or one advocate** for 20 minutes. Follow [INTERVIEW_GUIDE.md](INTERVIEW_GUIDE.md). The number we most need:
  *how many hours does one complaint take an officer?* The forecasts assume 4.
