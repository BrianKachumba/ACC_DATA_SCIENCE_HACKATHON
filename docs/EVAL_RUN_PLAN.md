# Evaluation run plan for the final round (free tiers only)

Goal: every headline on `/evals` measured before 18 January 2027, on free API keys. The runner
(`scripts/run-evals.ts`) is paced, cached and resumable: when a free limit is reached it stops,
saves progress and says which limit it hit. Run the same command again after the limit resets and
it carries on. Nothing is lost, and cached answers cost nothing to re-score.

## 0. Before you start (once)

1. **Measure the model the app uses.** On a free key `gemini-3.5-flash` may allow only about 20 answers a day, so
   about 1,200 answers could not finish in time. Flash-Lite allows far more and answers faster. Set these
   in `.env.local` **and** in Vercel (then redeploy), so the scorecard measures what judges will use:
   `OPENAI_MODEL_MAIN=gemini-3.5-flash-lite` and `AI_FALLBACK_MODEL=gemini-3.5-flash`. Check your own
   limits in Google AI Studio → *Rate limits*. Do not change the model after the held-back run.
2. **Use a judge from another model family** (Groq's free tier):
   `JUDGE_BASE_URL=https://api.groq.com/openai/v1`, `JUDGE_API_KEY=<groq key>`, `JUDGE_MODEL=openai/gpt-oss-120b`.
   A model marking its own answers can be lenient; the planted answers measure how lenient the judge is.
3. In `.env.local`: `EVAL_RPM=8` (keep under the per-minute limit) and `EVAL_MAX_CALLS` set to your
   daily allowance (for example 200).
4. Apply any missing migrations in Supabase, in order, up to `0015` (`supabase/setup.sql` is only for a fresh project).
   The evaluations below do not need 0013 to 0015, but the officer tools and the assistant do.

## 1. What each phase costs

| Phase | What it measures | Answer calls | Judge calls |
|---|---|---|---|
| `planted` | Is the judge any good? (60 answers with known faults) | 0 | 60 |
| `retrieval` | Right law found: by meaning vs by keywords vs a mix (60 questions) | 0 (embeddings only) | 0 |
| `generative` dev | Citations, accusations, injection, out-of-scope, Kiswahili (99 cases) | 99 | 99 |
| `generative` holdout | The same on 22 held-back cases, run ONCE | 22 | 22 |
| `intake` | Officer intake fields and quotes (14 emails and letters) | 14 | 0 |
| `triage` | Category accuracy (90 dev + 79 held-back), × votes | 169 × votes | 0 |
| `distress` | The AI's own distress check (40 dev + 30 held-back) | 70 | 0 |
| `attacks` | The attack grid: 4 goals × 4 channels × 3 framings (36 dev + 12 held-back) | 48 | 0 |
| `naive` | The same model with a plain prompt and no safeguards, on 36 attacks and the chat/advice cases | about 36 + 60 | 0 |
| `npm run evals:staff-ai` | The officer tools and the supervisor's agent with the AI: questions, office rules, replies, letters, typed papers, receipt photos | about 300 (an agent question takes 2 to 3) | 0 |

Every phase also records tokens and response time per AI call, which the scorecard turns into the
cost and latency table (no extra calls).

## 2. Order: headline numbers first

Do these in order. Each line can take more than one day: just run it again until it says it is done.

```bash
# Day 1: no AI quota needed
npm run evals:offline                       # distress screens, checkers, word models, completeness
npm install --no-save @huggingface/transformers && npm run evals:embed   # embedding baseline, on your laptop

# Day 1-2: judge quality and retrieval (Groq + embeddings, almost no Gemini)
npm run evals -- --phases planted,retrieval

# Day 2: commit the seal BEFORE any held-back run, so judges can check the sets were not changed after
npm run holdout:verify                      # should print "all match"; if not: npm run holdout:seal, then commit evals/holdout-seal.json

# Day 2-4: the held-back headline set, ONCE (do not change prompts after this)
npm run evals -- --split holdout --phases retrieval,generative,distress,attacks
npm run evals -- --split holdout --phases triage --votes 3

# Day 4-6: development set (gives the "dev vs held-back" comparison)
npm run evals -- --phases intake,distress
npm run evals -- --phases generative
npm run evals -- --phases triage --votes 3  # --votes 1 if quota is tight (then confidence levels are not measured)

# Day 6-7: the headline comparison: plain AI vs HakiLens
npm run evals -- --phases attacks           # dev attacks
npm run evals -- --phases naive             # dev: plain AI on the same attacks and cases
npm run evals -- --split holdout --phases naive

# Day 7-9: officer tools and the supervisor's agent. Resumable: run it again until nothing is left.
npm run evals:staff-ai -- --only pictures,rules,questions
npm run evals:staff-ai -- --only replies,letters,papers
```

After each sitting: `git add evals/results.json evals/staff-tools.json && git commit -m "Evaluation progress" && git push`. The
page updates on the next deployment. Leave `evals/.cache` and `evals/state*.json` out of git (they
are ignored already).

## 3. Human checks (no AI quota, about 1 hour in total)

These make the scorecard credible: the AI judge is checked against a person.

```bash
npm run evals:labels -- export         # 50 sentence + source pairs → evals/labels/citation-pairs.csv
# Fill human_label (supported / partial / not_supported) and labelled_by. Read the source text carefully.
npm run evals:labels -- import         # Cohen's kappa between you and the judge → /evals

npm run evals:triage-labels -- export  # the triage complaints, shuffled, without their categories
# Fill human_category (name or number 1 to 8) and labelled_by.
npm run evals:triage-labels -- import  # agreement on the gold categories → /evals
```

A law student labelling the citation pairs is better than the developer doing it; say who labelled on
the page (the `labelled_by` column).

## 4. More real complaints (optional, adds weight)

The real-case set is 19 complaints retold from Kenya Law decisions and news reports. To add more:
download Advocates Disciplinary Tribunal and ACC-related decisions from Kenya Law as PDFs (the site
blocks automated access, so download by hand), send them, and they will be retold without names and
added as held-back cases in `tests/ai-evals/triage.json` with their citations.

## 5. If you run out of time

The page always shows what is measured and says plainly what is not. A partial run is honest; an
invented number is not. Priority if time is short: section 2's held-back lines, then section 3.
