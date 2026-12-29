# Deploy HakiLens to Vercel (about 15 minutes)

You already have a working Supabase project with the demo data, so the live site will use the same
database: nothing to re-seed.

## 1. Before you deploy (Supabase SQL Editor)
Run any migration you have not run yet, in order (each is safe to run once):
- `supabase/migrations/0004_similar_complaints.sql`
- `supabase/migrations/0005_assisted_mode.sql`
- `supabase/migrations/0006_access_rules_and_intake.sql` (December 2026: access rules enforced in the
  database, officer intake, duplicate check, retrieval comparison for the evals)
- `supabase/migrations/0007_pause_clock.sql` (the 30-day clock pauses while the ACC waits for information from
  the complainant). Run it **before** deploying code that includes it: the queue page reads its new column.
- `supabase/migrations/0008_advocate_reply.sql` (the advocate's right of reply: reply links and responses).
- `supabase/migrations/0009_kb_explanations.sql` (plain Kiswahili and English explanations of law sections, saved once).
- Then `0010` to `0015`, in order (staff messages, triage votes, record integrity, receipts, case ownership, officer tools).

Before you run 0006 or later on the live project, run the local access tests (`sudo bash supabase/tests/run-local.sh`,
31 tests) or check that the GitHub Actions *database-access-rules* job is green.

## 2. Import the repo
1. Go to **vercel.com** → sign in with GitHub (the BrianKachumba account).
2. **Add New… → Project** → pick **BrianKachumba/HakiLens** → **Import**.
3. Framework: Next.js (detected). Leave build settings as they are.

## 3. Environment variables
Before clicking Deploy, open **Environment Variables** and add each line from your `.env.local`
(copy the values, not this list):

| Name | Notes |
|---|---|
| `NEXT_PUBLIC_SUPABASE_URL` | |
| `NEXT_PUBLIC_SUPABASE_ANON_KEY` | |
| `SUPABASE_SERVICE_ROLE_KEY` | secret: never paste it anywhere else |
| `AI_API_KEY` | your Gemini key |
| `AI_BASE_URL` | `https://generativelanguage.googleapis.com/v1beta/openai/` |
| `OPENAI_MODEL_MAIN` | `gemini-3.5-flash-lite` (the model measured on `/evals`) |
| `OPENAI_MODEL_FAST` | e.g. `gemini-3.5-flash-lite` |
| `AI_FALLBACK_MODEL` | `gemini-3.5-flash` |
| `EMBEDDING_MODEL` | `gemini-embedding-001` |
| `AI_REASONING_EFFORT` | `low` |
| `AI_TIMEOUT_MS` | `60000` |
| `AUDIT_SALT` | any random words |
| `AI_RATE_LIMIT_PER_HOUR` | `60` for the judging period |

Tip: Vercel lets you paste the whole `.env.local` content into the first box; it splits it into lines.

Then **Deploy**. It takes 2 to 3 minutes. You get an address like `https://hakilens-xxxx.vercel.app`.

## 4. Tell Supabase about the live address
Supabase → **Authentication → URL Configuration**:
- **Site URL:** your Vercel address
- **Redirect URLs:** add `https://YOUR-ADDRESS.vercel.app/auth/callback` (keep the localhost one too)

## 5. Smoke test on the live site (5 minutes)
1. Open the address in a private window. Landing page loads; EN | SW switch works.
2. `/evals` shows the scorecard.
3. Log in as `otieno.demo@example.com` / `HakiLens-Demo-2026` → open the case → ask the chat
   *"Can the ACC order my advocate to give back my money?"* → the answer cites Advocates Act s.53.
4. Log in as `officer.achieng.demo@example.com` → queue loads → open a complaint → **Similar** tab →
   **Compute similarity**.
5. Sign up a brand-new account (Confirm email OFF in Supabase for the judging period, so judges are not
   blocked by the email limit).

If a page shows an error, open Vercel → your project → **Logs**; the red line says why.

## 6. Your live address in the docs
README.md and JUDGES.md point to https://acc-data-science-hackathon.vercel.app. If the address changes,
replace it in both (run from the project folder):
```
sed -i 's#https://acc-data-science-hackathon.vercel.app#https://your-new-address.vercel.app#g' README.md JUDGES.md
```
Then commit and push. Your submission links: the live site, the repository, and JUDGES.md.
