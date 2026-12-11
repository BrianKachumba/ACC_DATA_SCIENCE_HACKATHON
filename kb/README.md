# Knowledge base

HakiLens only states law or procedure when it can cite a chunk from this folder. If nothing
relevant is here, the AI says "I could not find a source". **So the quality of the demo depends
on what you put here.**

## Format

One Markdown file per document. Files starting with `_` are ignored by the ingest script.

```
---
title: Advocates Act (Cap. 16)
source_name: Kenya Law
source_url: https://new.kenyalaw.org/akn/ke/act/1989/18/eng
doc_type: statute          # statute | rules | code | case | guide
effective_date: 2022-12-31 # version date you copied
status: current            # current | repealed (repealed is excluded at query time)
licence_note: Public law text from Kenya Law
---
## s.53 Complaints against advocates
<exact text of the section>

## s.60 ...
```

Each `##` heading becomes a citation label (for example "Advocates Act s.53 Complaints against
advocates"), so use the real section numbers. Paste the **exact official text**; do not
paraphrase statutes.

Then run `npm run ingest` (or paste one file into the Admin page).

## Loaded (verbatim from Kenya Law PDFs, checked word by word)

| File | Document | Version | Provisions |
|---|---|---|---|
| `advocates-act.md` | Advocates Act (Cap. 16) | as at 26 Apr 2024 | 86 sections (repealed ones and the transitional Second Schedule left out) |
| `advocates-remuneration-order.md` | Advocates (Remuneration) Order, L.N. 64/1962 | as at 31 Dec 2022 | 90 paragraphs + Schedules 1 to 12 |
| `advocates-accounts-rules.md` | Advocates (Accounts) Rules, L.N. 137/1966 | as at 31 Dec 2022 | rules 1 to 16 |
| `acc-structure-procedure-rules.md` | Advocates (Complaints Commission) (Structure and Procedure) Rules, L.N. 213/2003 | as at 31 Dec 2022 | rules 1 to 10 (meetings, quorum, voting only) |
| `acc-how-to-complain.md` | HakiLens plain-language summary of public ACC information | 10 Dec 2026 | replace with official ACC text when available |

The ACC's complaint powers are in **section 53 of the Advocates Act**, not in L.N. 213/2003.

### Adding another Kenya Law document
1. Download the PDF from new.kenyalaw.org (Download PDF button).
2. Convert it (needs `pdftotext` from poppler-utils):
   ```
   python3 -I scripts/kenyalaw-pdf-to-kb.py path/to/file.pdf kb/name.md --style act --title "Name of Act (Cap. N)"
   ```
   `--style act` for Acts (s.N), `order` for Orders with Schedules (para. N), `rules` for rules with headings (r.N),
   `numbered` for rules without headings.
3. Open the .md and compare two or three sections with the PDF.
4. `npm test` (checks every file), then `npm run ingest -- kb/name.md`.

### Still worth adding
Constitution of Kenya 2010 (Articles 47, 48, 50, 159), Civil Procedure Act and Rules (adjournments, appeals),
Law Society of Kenya Code of Standards of Professional Practice and Ethical Conduct (check its licence first).

Record `source_url` and `licence_note` for every document. Do not ingest anything whose licence forbids it.
Kenya Law PDFs are CC BY-NC-SA 4.0: non-commercial use, with attribution, adaptations shared alike.
