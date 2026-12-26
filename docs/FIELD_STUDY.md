# Field study: HakiLens on real disciplinary decisions

**Question.** Our triage numbers come from complaints we wrote or collected. Does the offline triage
model (the one HakiLens falls back on when the AI is unavailable) put *real* complaints about
advocates in the right category? And do the cases that reach a disciplinary decision look like what
the ACC receives?

**Why it matters to judges.** It is the only test of HakiLens on data nobody on the team wrote, and
the labels are set before anyone looks at the model's answers.

Time needed: about 4 to 6 hours for 40 decisions (most of it reading).

## Step 1. Collect 40 or more decisions (about 1.5 hours)

1. Go to Kenya Law's case-law search: https://new.kenyalaw.org/judgments/
2. Search for each of these, one at a time:
   - `"Advocates Disciplinary Tribunal"`
   - `"Disciplinary Tribunal of the Law Society of Kenya"`
   - `"Advocates Complaints Commission"`
3. Keep a decision if it describes **what the complainant said the advocate did** (most Tribunal
   decisions, and High Court appeals or judicial reviews of Tribunal decisions, do). Skip it if it is
   only about procedure (for example a stay application with no facts).
4. Download each as PDF into `research/field-study/pdfs/`. Name it something short, such as
   `2021-adt-45.pdf`. Aim for a spread of years.
5. Keep a list of the URLs in `research/field-study/sources.txt` (one per line). Public judgments
   are fine to use for research; **do not commit the PDFs** if any decision names a private
   complainant and you are unsure. `.gitignore` already leaves the PDFs and text out.

## Step 2. Extract the text and build the labelling sheet (5 minutes)

```bash
bash scripts/field-study/extract.sh
```

This needs `pdftotext` (Ubuntu or WSL: `sudo apt install poppler-utils`; macOS: `brew install poppler`).
It writes `research/field-study/labels.csv`, one row per decision, with a `complaint_excerpt` column:
the passage that most likely describes the complaint. **Read it and fix it** if it picked the wrong
passage: paste in 2 to 5 sentences that describe what the complainant says happened, in the
decision's own words.

## Step 3. Label (about 2.5 hours)

Open `labels.csv` in Excel or Google Sheets. For each row fill in:

| Column | What to write |
|---|---|
| `human_category` | Exactly one of the categories in `config/acc.json` → `categories` (copy and paste, the spelling must match). Choose what the **complaint** is mainly about, not what the Tribunal found. |
| `outcome` | One of: `Struck off`, `Suspended`, `Fined`, `Admonished`, `Ordered to pay or account`, `Dismissed`, `Withdrawn`, `Other` |
| `second_labeller_category` | Optional but strongly recommended: ask a second person (a law student is ideal) to label **at least 15** rows without seeing your labels. This gives inter-labeller agreement, which tells judges how hard the task is even for people. |
| `notes` | Anything odd. |

Do not run HakiLens on the text before labelling: the sheet deliberately hides its answers so they
cannot influence you.

Save as CSV (comma separated, UTF-8).

## Step 4. Analyse (1 minute)

```bash
npx tsx scripts/field-study/analyse.ts
```

It writes `evals/field-study.json` and prints the headline. It reports:

- **Accuracy of the offline triage model** with a 95% Wilson interval, and Cohen's kappa
  (agreement beyond chance).
- **Majority baseline**: the accuracy of always guessing the most common category. The model must
  beat this to be worth anything.
- **Inter-labeller kappa** if you filled in the second labeller's column.
- **Chi-square goodness-of-fit** of the categories against the ACC's July–September 2026 intake
  mix (`config/acc-complaint-mix.json`). A small p means decided cases differ from what the ACC
  receives (for example, money cases may be over-represented because they are more often proved).
- A confusion list (which categories the model mixes up) and the outcome counts.

## Step 5. Publish

```bash
git add evals/field-study.json research/field-study/labels.csv research/field-study/sources.txt
git commit -m "Field study: N Tribunal decisions labelled and analysed"
```

The `/research` page shows the result automatically (section 8). Whatever the number, report it as
it is: a modest score on real data, honestly measured, is worth more to judges than a high score on
our own test set. If it is low, say so and say what it tells us (the offline model is a fallback; the
AI triage is the main path).

## Optional: the AI triage on the same decisions

If you have free-tier quota left, the AI's triage can be measured on the same rows. Ask me (or add a
`field` phase to `scripts/run-evals.ts` that reads `labels.csv` and calls the triage pipeline on each
`complaint_excerpt`).
