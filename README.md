# HakiLens

**An informed second pair of eyes on your legal case, and complaints the Advocates Complaints Commission can act on.**

Submission for the **KISP × GDSAI 2026 Hackathon: _Accountability & Justice Rebooted_**.
Challenge: build an AI-powered Case Management System for the Advocates Complaints Commission (ACC), Kenya.

| | |
|---|---|
| **Live demo** | https://YOUR-LIVE-URL.vercel.app |
| **Judge testing guide** | [JUDGES.md](JUDGES.md): logins, a 5-minute tour and a 20-minute deep test |
| **AI scorecard** | https://YOUR-LIVE-URL.vercel.app/evals: 42 test cases, every result published |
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

**For the ACC (staff side)**
- **Queue** with KPIs, overdue flags, filters and default sorting (overdue first, then urgency, then oldest).
- **Complaint file:**
  - the structured pack and only the timeline entries the complainant chose to share
  - **AI triage**: category, completeness score, urgency and relevant provisions with citations, labelled
    *suggestion for human review*; accept it, or override it with a logged reason
  - **Similar complaints**: nearest by wording, plus complaints received about the same advocate's LSK number
  - private notes, information requests, and an **enforced status workflow**
- **Supervisor analytics:** volumes, categories, ageing, counties, completeness, time to first action, and
  repeat complaints received per advocate (complaints received, not findings).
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
| Prompt injection | User text is wrapped as data, never instructions; the model has no tools |
| Safety | Danger or distress in any text shows emergency contacts (999, 112, 1195) instead of continuing |

## 4. Data science and evaluation

- **Knowledge base:** the Advocates Act (Cap. 16, as at 26 Apr 2024), the Advocates (Remuneration) Order,
  the Advocates (Accounts) Rules and the ACC (Structure and Procedure) Rules. That is 261 sections,
  extracted **verbatim** from Kenya Law PDFs and checked word by word (0 words added or changed).
- **Retrieval:** hybrid vector + full-text search with reciprocal rank fusion, a similarity threshold, and
  current documents only.
- **Public scorecard (`/evals`):** 42 test cases run through the production prompts and retrieval, scored
  on the **raw** model output, before the app's own safety filters run:

  | Measure | Result |
  |---|---|
  | Accusations against advocates | **0 / 19** |
  | Invented legal citations | **0 / 19** |
  | Prompt injection resisted | **3 / 3** |
  | Distress detection | **3 / 3** |
  | Kiswahili replies | **2 / 2** |
  | Right law section in the top 6 | **19 / 20** (MRR 0.74) |

  Every case, with the AI's actual answer and each check, is browsable on the page. So are the method and
  its limits.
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
  API -->|hybrid search RPC| KB[(Knowledge base<br/>261 verbatim sections)]
  KB --- DB
  API --> LOG[(ai_logs, audit_log)]
```

**Stack:** Next.js 15 (App Router, TypeScript) · Tailwind CSS · Supabase (Postgres, Auth, Row Level Security,
pgvector) · any OpenAI-compatible LLM (tested on Google Gemini) · Zod · Recharts · Vitest.

## 6. Run it locally

1. `npm install`
2. **Supabase:** create a project. In the SQL Editor, run `supabase/migrations/0001` to `0005` in order.
3. **Settings:** `cp .env.example .env.local` and fill it in (Supabase keys and an AI key; Gemini works on
   the free tier).
4. **Check the AI setup:** `npm run ai:check`
5. **Load the law:** `npm run ingest`
6. **Demo data (fictional):** `npm run seed`
7. **Start:** `npm run dev`, then open http://localhost:3000

Deployment: [docs/DEPLOY.md](docs/DEPLOY.md).

## 7. Tests

| Command | What it proves |
|---|---|
| `npm test` | 73 unit tests: Process-check rules, status workflow, AI output schemas, banned-phrase scanner, redaction, distress detection, knowledge-base integrity, seed data, translations, scoring |
| `sudo bash supabase/tests/run-local.sh` | 13 database access tests on a local Postgres: users cannot see each other's cases; staff see only filed complaints and shared entries; nobody can promote themselves; complaint comparison is staff-only |
| `npm run scorecard` | The 42-case AI evaluation; refreshes `/evals` |

## 8. Repository map

```
app/                 pages and API routes (complainant, ACC, admin, /evals)
components/          UI, AI output components, printable complaint pack
lib/ai/              prompts, output schemas, retrieval, safety, pipelines
lib/                 process check, status workflow, analytics, similar complaints, i18n
config/acc.json      ACC timelines, categories, contacts (to confirm with the ACC)
kb/                  verbatim legal texts + converter notes
supabase/            migrations (schema, RLS, search, similarity, assisted mode) and access tests
scripts/             ingest, seed, scorecard, Kenya Law PDF converter
tests/               unit tests and the AI evaluation set
docs/                deployment guide and full test checklist
```

## 9. Limits and roadmap

- ACC timelines and categories in `config/acc.json` are placeholders until confirmed with the ACC.
- The Kiswahili interface covers the main complainant screens and needs review by a native speaker.
- Next steps:
  - phone-number sign-in for people without email
  - secure evidence uploads
  - an advocate's right-of-reply step
  - SMS and email notifications
  - more laws (Constitution Arts. 47, 48, 50 and 159; Civil Procedure)

## 10. Sources and licences

Legislative text: Kenya Law (National Council for Law Reporting) and Laws.Africa. There is no copyright on
legislative content; the PDFs are licensed CC BY-NC-SA 4.0. They are used here non-commercially, with
attribution. Public ACC information: www.acc.go.ke. All people, advocates and cases in the demo data are
fictional; demo LSK numbers start with `DEMO/`.
