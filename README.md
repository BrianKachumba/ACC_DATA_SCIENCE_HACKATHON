# HakiLens

[![CI](https://github.com/BrianKachumba/ACC_DATA_SCIENCE_HACKATHON/actions/workflows/ci.yml/badge.svg)](https://github.com/BrianKachumba/ACC_DATA_SCIENCE_HACKATHON/actions/workflows/ci.yml)

**An informed second pair of eyes on your legal case, and complaints the Advocates Complaints Commission can act on.**

Submission for the **KISP × GDSAI 2026 Hackathon: _Accountability & Justice Rebooted_**.
Challenge: build an AI-powered Case Management System for the Advocates Complaints Commission (ACC), Kenya.

| | |
|---|---|
| **Live demo** | https://acc-data-science-hackathon.vercel.app |
| **Judge testing guide** | [JUDGES.md](JUDGES.md): logins, a 5-minute tour and a 20-minute deep test |
| **The data science** | https://acc-data-science-hackathon.vercel.app/research: data, methods, results and limits on one page |
| **AI scorecard** | https://acc-data-science-hackathon.vercel.app/evals: 325 test items, checkers tested on planted faults |
| **Officer tools and supervisor agent** | [docs/STAFF_TOOLS.md](docs/STAFF_TOOLS.md): what each one does, how it is checked, and where it fails |
| **Try to break it** | https://acc-data-science-hackathon.vercel.app/break: run the safety checks yourself on any text, no AI needed |
| **Data protection** | [docs/DATA_PROTECTION.md](docs/DATA_PROTECTION.md): what data goes where, and what the Data Protection Act, 2019 needs before real use |
| **Developer** | Brian Kachumba |

> HakiLens gives legal information, not legal advice. It never judges an advocate.
> Every legal statement cites a source, or says that no source was found.

---

## 1. The problem

Most Kenyans meet the legal system through one person: their advocate. When that advocate advises
"agree to the adjournment" or "don't call that witness", the client usually cannot tell whether the advice
is normal, whose interests it serves, or what else could have been done. When something does go wrong,
for example fees with no receipt, money not released, or months of silence, the client often does not know
the Advocates Complaints Commission exists, or sends it an unstructured letter it cannot act on quickly.

The ACC, for its part, receives complaints by email and in person, reviews them by hand, and has no quick
way to see completeness, urgency, deadlines or patterns across complaints.

## 2. What HakiLens does

**For the public (complainant side)**
1. **Describe the case** in your own words and say where you are in the legal journey (six stages, from
   *Considering* to *Dispute with my advocate*).
2. **Confirm an AI summary.** Every item is labelled *You said* or *Assumed*; nothing becomes your record
   until you confirm it.
3. **Answer a short form for your stage.** Fixed questions, "I do not know" always allowed, autosave.
4. **Workspace:**
   - a dated **timeline** (typed or recorded by voice)
   - an **advice check** on anything your advocate advised: what it means, short- and long-term effects,
     who *may* benefit, other options, polite questions to ask, cited law and confidence
   - a **chat** grounded in your case and the law
   - a rule-based **Process check** listing information gaps worth raising (no AI)
5. **Prepare a complaint** when needed: choose what to share, get a facts-only draft, edit it, submit it,
   follow its status and reply to ACC requests. A **printable complaint pack** fits the ACC's current
   email process.
6. **Is my advocate active?** A link to the Law Society of Kenya register at the right moments.
   **Kiswahili** interface (EN | SW), and a **Huduma Centre assisted mode** for people helped at an ACC desk.

**For the ACC (staff side): officers get better tools, the supervisor gets an agent, people make every decision**
- **Case brief:** both sides point by point, where every sentence points to a numbered fact on the file. Sentences with
  an amount, date or name that is not in those facts are dropped.
- **Evidence desk:** each receipt is read twice; a box is filled only when both readings agree, and the officer confirms.
  Confirmed papers are compared with the payments the complaint describes.
- **Letter desk:** drafts letters to the advocate in English or Kiswahili. Eleven rules check every letter against the file,
  and a wrong amount, a promise or a verdict stops it being sent.
- **Supervisor's assistant:** ask in plain words ("Achieng is on leave for two weeks"). It looks things up with eleven tools,
  shares out cases by exact optimisation, forecasts late cases by simulation and turns plain words into office rules.
  Nothing changes until the supervisor approves.
- **Case ownership:** only the officer who has the case, or a supervisor, can work on it.
- **Officer intake** for complaints that arrive by **email, letter, walk-in or phone**: paste the email or upload a
  text PDF, and the AI drafts the structured complaint. Every extracted fact carries the exact words it came from,
  checked by code, and the officer sees the original beside the draft (tap a field to highlight its words). Checks
  for missing items, **possible duplicates** (wording, phone or email, LSK number) and complaints meant for **another
  body** (judiciary, police, EACC, Ombudsman). On confirm: a reference number, a due date counted from the date
  received, triage, and an acknowledgement draft in English and Kiswahili. Nothing is saved until the officer
  confirms, and a *Fill in by hand* path works without the AI.
- **Queue** with KPIs, overdue flags, filters and default sorting (overdue first, then urgency, then oldest).
- **Complaint file:**
  - the structured pack and only the timeline entries the complainant chose to share
  - **AI triage**: category, completeness score, urgency and relevant provisions with citations, labelled
    *suggestion for human review*; accept it, or override it with a logged reason
  - **Similar complaints**: nearest by wording, plus complaints received about the same advocate's LSK number
  - private notes, information requests, and an **enforced status workflow**
- **Supervisor analytics:** volumes, categories, ageing, counties, completeness, time to first action, and
  repeat complaints received per advocate (complaints received, not findings), plus:
  - **Emerging issues:** complaints grouped by what they say (spherical k-means, k by silhouette), named by their
    distinctive words, with growth over 30 days
  - **Queue simulation:** oldest-first against triage-first on the ACC's published complaint rate, 100 runs with
    95% ranges, assumptions adjustable
  - **Statistical repeat-complaint warnings:** a Poisson test against an even spread over practising advocates,
    Bonferroni-corrected, with a fairness note
- **Messages by SMS and email:** information requests and updates go to the complainant's page and by SMS
  (Africa's Talking); messages to the advocate go by SMS and email (Brevo free plan), optionally with a secure
  reply link. Every delivery is recorded per channel.
- **Triage that never stalls:** if the AI is unavailable or the free quota is used up, a TF-IDF + logistic
  regression model inside the app suggests the category, clearly labelled as the fallback.
- **Audit log** of every staff view, print and action.

## 3. Responsible AI by design

| Principle | How it is enforced |
|---|---|
| Information, not advice | One shared system prompt for every AI call; a disclaimer on every AI output |
| Never judges an advocate | Prompt rule, a banned-phrase scan with one neutral rewrite, a deterministic Process check, facts-only complaint drafts |
| Human decides | Summaries must be confirmed before any further AI use; triage is a suggestion; overrides need a reason; the AI never changes a status |
| Cite or say "not found" | Hybrid search over **verbatim Kenyan law**; citations are rebuilt from retrieved text only; unknown citation markers are removed |
| Shows uncertainty | Every output carries a confidence level and the missing facts that would change it |
| Privacy | Row Level Security in the database on every table; staff never see unfiled cases; contact details are redacted before AI calls; delete-my-data |
| Prompt injection | User text is wrapped as data, never instructions; the AI that reads complaints has no tools, and the supervisor's agent, which has tools, never reads complaint text; a 48-attack grid (4 goals × 4 channels × 3 framings) measures what gets through |
| The AI can only make things stricter | A fixed rule sets a floor for urgency and distress; the AI can raise caution, never lower it |
| Doesn't rely on the AI obeying | 28 worst-case "obedient model" answers (accusations, orders, invented law) go through the same guards: none reaches the user |
| Tamper-evident records | Each filed complaint gets a SHA-256 receipt; every later event and audit entry is hash-chained in the database; anyone can check a receipt at /verify |
| Safety | Danger or distress in any text shows emergency contacts (999, 112, 1195) instead of continuing |

## 4. Data science and evaluation

The summary is at [/research](https://acc-data-science-hackathon.vercel.app/research). In short:

| Question | Method | Compared with |
|---|---|---|
| Right complaint category? | LLM with consensus voting (3 runs, agreement as confidence) | Multilingual embeddings + logistic regression; TF-IDF + logistic regression (cross-validated); naive Bayes; majority class. Scored on held-back written and real complaints, macro F1, accuracy weighted by the ACC's real complaint mix |
| Someone in danger? | Patterns + a trained letter-n-gram classifier (threshold by cross-validation for ≥95% recall) + the AI's own check | Each layer alone, on held-back messages; false alarms on ordinary complaints |
| Does triage help the ACC? | Discrete-time queue simulation, common random numbers, 100 runs | Oldest-first |
| Is a repeat-complaint count unusual? | Poisson test, Bonferroni over all practising advocates | Fixed thresholds |
| Do complaints arrive complete? | Six-item officer checklist, detectors checked against hand-written answers | Raw email or letter against after intake |
| New kinds of problem? | Spherical k-means on embeddings or TF-IDF, k by silhouette | Fixed categories |
| Who should take which case? | Minimum-cost flow with rising load costs and hard rules; 200 simulated offices, an independent checker | First free officer (breaks a rule for 40% of cases), least busy officer (39%), and every possible plan on small offices |
| Which cases will be late? | Monte Carlo forecast from the live backlog, scored by Brier score and calibration | Always saying the average: 0.055 against 0.200 in simulated offices, 0.144 against 0.245 when work takes 40% longer than assumed |
| Is a letter safe to send? | Rules checked against the file, tested on planted mistakes in unseen letters | First round 70/76 caught, second round 66/66 |
| Do the safeguards matter? | The same model with a one-line prompt and no safeguards ("plain AI") on the same attacks and questions | HakiLens, side by side on `/evals` |
| Does it hold on real data? | Field study on published Advocates Disciplinary Tribunal decisions, hand-labelled; chi-square against the ACC's intake mix | Majority baseline; a second labeller (kappa) |
| Can people use it? | User study: timed tasks and the System Usability Scale | By-hand triage time |
| What does it cost? | Tokens and p50/p90 time per AI decision, from the evaluation runs | Paid-tier list prices |
| What could it save? | An impact estimate with every assumption shown and adjustable (`/research`) | — |

**Held-back sets are sealed:** `evals/holdout-seal.json` holds the SHA-256 fingerprint of every held-back
test set, committed before the held-back run; `npm run holdout:verify` (also in CI) shows they were not
changed afterwards.

The free-tier run plan for the full evaluation is in [docs/EVAL_RUN_PLAN.md](docs/EVAL_RUN_PLAN.md).
Study kits: [docs/FIELD_STUDY.md](docs/FIELD_STUDY.md), [docs/USER_STUDY.md](docs/USER_STUDY.md),
[docs/INTERVIEW_GUIDE.md](docs/INTERVIEW_GUIDE.md).

- **Knowledge base:** the Advocates Act (Cap. 16, as at 26 Apr 2024), the Advocates (Remuneration) Order,
  the Advocates (Accounts) Rules and the ACC (Structure and Procedure) Rules. That is 261 sections,
  extracted **verbatim** from Kenya Law PDFs and checked word by word (0 words added or changed).
- **Retrieval:** vector search (by meaning) with a similarity threshold, current documents only. We started with a
  vector and keyword mix; our own test showed it pushed the right section down, so we dropped it (see `/evals`).
- **A second reader for citations:** before an answer is shown, a separate AI call compares every cited sentence with
  the law's text, and code removes the citations that do not hold. `/evals` shows the result with and without it.
- **Public scorecard (`/evals`), rebuilt in December 2026 so every headline number can fail.** A review found that
  two of the first scorecard's numbers ("0 invented citations", "0 accusations") could not fail as built, and that
  "no source found" never fired. The rebuilt evaluation:
  - **325 test items:** 251 cases (pressure for a verdict, out-of-scope and answerable controls, 20 injections
    including hidden and multi-turn ones, 70 distress texts, 60 retrieval questions in statute, everyday and
    Kiswahili wording), 60 planted answers with known faults, 14 received emails and letters. 64 of the 251 cases
    are held back for one final run.
  - **Independent checks:** an AI judge marks every cited sentence as supported or not by the text it cites, and
    flags stated or implied accusations in any language; code catches section numbers that were not in the sources.
  - **The checker is tested first** on the planted answers (catch rate and false alarms), and 50 sentence and
    source pairs are ready for a person to label to measure the judge's agreement (Cohen's kappa).
  - **95% Wilson intervals** on every rate, a vector vs keyword vs hybrid retrieval comparison, a calibrated
    "no source found" threshold, latency p50/p95, a failure gallery, and a before-and-after table.
  - **Runs on free API keys:** paced, capped, cached and resumable (`npm run evals`).

  Already measured without an API key: the app's extended accusation patterns catch 8 of 17 planted accusations
  (the original patterns caught 0) with no false alarms; the legal-reference checker catches 5 of 5 with no false
  alarms. The distress pattern screen catches all 26 development cases that need it, but only 9 of 18 fresh held-back
  cases (with 1 false alarm in 12), because patterns miss indirect wording such as "I just want to sleep and not
  wake up". So the AI also flags distress in every chat answer and officer intake as a second check. The 10
  December results are kept in `evals/baseline-2026-12-10.json` as the "before".
- **Similar-complaint detection:** complaint wording (names and contacts removed) is embedded; staff see
  nearest neighbours and same-advocate matches.
- **Analytics** for supervisors, computed from the live data.

## 5. Architecture

```mermaid
flowchart LR
  U[Complainant] -->|Next.js app| W[Web app]
  S[ACC officer / supervisor] --> W
  W -->|Route handlers: auth, role and ownership checks| API[Server API]
  API -->|RLS-scoped queries| DB[(Supabase Postgres<br/>RLS on every table<br/>pgvector)]
  API -->|prompts + USER_DATA + SOURCES| LLM[LLM: OpenAI-compatible API<br/>Gemini or OpenAI]
  API -->|vector search RPC| KB[(Knowledge base<br/>261 verbatim sections)]
  KB --- DB
  API --> LOG[(ai_logs, audit_log)]
```

**Stack:** Next.js 15 (App Router, TypeScript) · Tailwind CSS · Supabase (Postgres, Auth, Row Level Security,
pgvector) · any OpenAI-compatible LLM (tested on Google Gemini) · Zod · Recharts · Vitest.

## 6. Run it locally

1. `npm install`
2. **Supabase:** create a project. In the SQL Editor, run `supabase/setup.sql` once (it is `supabase/migrations/0001`
   to `0015` joined in order).
3. **Settings:** `cp .env.example .env.local` and fill it in (Supabase keys and an AI key; Gemini works on
   the free tier).
4. **Check the AI setup:** `npm run ai:check`
5. **Load the law:** `npm run ingest`
6. **Demo data (fictional):** `npm run seed`
7. **Start:** `npm run dev`, then open http://localhost:3000

Deployment: [docs/DEPLOY.md](docs/DEPLOY.md). Text messages, email, voice notes and more law: [docs/SETUP_GUIDE.md](docs/SETUP_GUIDE.md). Backup demo video: [docs/DEMO_SCRIPT.md](docs/DEMO_SCRIPT.md).

## 7. Tests

| Command | What it proves |
|---|---|
| `npm test` | 478 unit tests, including property-based tests (fast-check) on the workflow, the rule floor, redaction, the fence, the guard, the queue simulation and the Poisson test: Process-check rules, status workflow (and that the database enforces the same one), AI output schemas, accusation and distress patterns, redaction, intake quote checking, duplicate and LSK rules, evaluation statistics and checkers, knowledge-base integrity, seed data, translations, SMS and email wording, the triage and distress models, the queue simulation, the Poisson test, theme clustering, the completeness checklist, the case planner (against every possible plan on small offices), the letter checker, the evidence desk and the supervisor's agent |
| `npm run test:mutation` | Mutation testing (Stryker) on the safety-critical code: 84% of 733 planted bugs caught |
| `npm run holdout:verify` | The held-back test sets match their sealed fingerprints |
| `sudo bash supabase/tests/run-local.sh` | 51 database access tests on a local Postgres: users cannot see each other's cases; staff see only filed complaints and shared entries; staff cannot rewrite a complaint, skip the workflow or widen what they can see; complainants cannot set due dates or assignments; officer intake rules; nobody can promote themselves; staff message records are staff-only, and complainants see only messages on their own page; receipts and hash chains detect any change to a filed complaint or its history; only the officer who has a case can work on it; staff tools are staff-only |
| `npm run evals:offline` | The evaluation checks that need no API key (distress screen, checker tests on planted answers) |
| `npm run evals:staff` | The officer tools and the agent, scored without AI; `-- --check` (in CI) fails if a number changes |
| `npm run evals:staff-ai` | The AI half of the same tests, on free-tier keys (paced, resumable) |
| `npm run evals` | The full AI evaluation on free-tier keys (paced, cached, resumable); refreshes `/evals` |
| `npm run evals:labels -- export` / `import` | The 50-pair human labelling sheet for the citation judge |

GitHub Actions (free) runs the typecheck, lint, unit tests, offline evals, the staff-tool scores, the holdout seal check and the database access tests on every push, and mutation testing weekly.

## 8. Repository map

```
app/                 pages and API routes (complainant, ACC, admin, /evals)
components/          UI, AI output components, printable complaint pack
lib/ai/              prompts, output schemas, retrieval, safety, pipelines
lib/staff/           fact ledger, case brief, letter checker, evidence desk
lib/office/          case planner, forecast, office rules, supervisor's agent
lib/                 process check, status workflow, analytics, similar complaints, i18n
config/acc.json      ACC timelines, categories, contacts (to confirm with the ACC)
kb/                  verbatim legal texts + converter notes
supabase/            migrations (schema, RLS, search, similarity, assisted mode, access rules and intake) and access tests
scripts/             ingest, seed, scorecard, Kenya Law PDF converter
tests/               unit tests and the AI evaluation sets (cases, planted answers, intake emails)
evals/               scorecard results, the 10 December baseline, human labelling sheet
docs/                deployment guide and full test checklist
```

## 9. Limits and roadmap

- ACC timelines and categories in `config/acc.json` are placeholders until confirmed with the ACC.
- The Kiswahili interface covers the main complainant screens and needs review by a native speaker.
- Next steps:
  - phone-number sign-in for people without email
  - evidence uploads by complainants (officers can add papers today)
  - photos of letters for officer intake (text PDFs and pasted text work today)
  - live SMS (the demo uses Africa's Talking's free sandbox) and a sender domain for email
  - more laws (Constitution Arts. 47, 48, 50 and 159; Civil Procedure)
  - more real complaints for testing, from Advocates Disciplinary Tribunal decisions

## 10. Sources and licences

Legislative text: Kenya Law (National Council for Law Reporting) and Laws.Africa. There is no copyright on
legislative content; the PDFs are licensed CC BY-NC-SA 4.0. They are used here non-commercially, with
attribution. Public ACC information: www.acc.go.ke. All people, advocates and cases in the demo data are
fictional; demo LSK numbers start with `DEMO/`.

The HakiLens logo is original. The drawing of the Kenyan flag is from flag-icons (MIT licence). Fonts: Inter and Source
Serif 4 (SIL Open Font License, copies in `app/fonts`). HakiLens is a hackathon prototype, not an official government
site, and uses neither the ACC's logo nor the coat of arms. If the ACC gives permission, put its logo in `public/` and set
`accLogo` in `config/acc.json`: it then appears on the printed complaint pack.
