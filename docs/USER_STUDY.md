# User study protocol

**Question.** Can complainants and ACC officers do the core tasks without help, and how usable do
they find it? How long does triage take with HakiLens compared with by hand?

**Participants.** 5 to 8 people in total is enough to find most usability problems (Nielsen &
Landauer, 1993): ideally 3 or more complainant-like users (people who have hired an advocate, any
background) and 2 or more officer-like users (law students, paralegals, or an ACC officer if one
will help). Include at least one person who prefers Kiswahili.

**Time.** About 30 minutes per participant. Remote over a video call (screen share) works.

## Before the session

- Use the live site and the demo accounts in JUDGES.md. Reset the demo data first if it is busy.
- Prepare one printed (or PDF) **paper complaint** for the manual triage timing, for example one
  of the complaints in `tests/ai-evals/triage.json` (dev split only).
- Have a stopwatch (phone) and `research/user-study/results.csv` open.

## Consent (read aloud, record "yes" in your notes)

> "Thank you for helping. We are testing a website, not you. There are no wrong answers: if
> something is hard, that is the website's fault and it helps us to know. The session takes about 30
> minutes. We will write down whether each task worked, how long it took and your answers to a short
> questionnaire. We will not record your name in our results, only a code like P1. Please use the
> made-up details we give you, not your own. You can stop at any time. Is that okay?"

Kiswahili: "Asante kwa kutusaidia. Tunajaribu tovuti, si wewe. Hakuna jibu baya: ikiwa kitu ni
kigumu, ni kosa la tovuti na inatusaidia kujua. Itachukua kama dakika 30. Tutaandika kama kila kazi
ilifanikiwa, ilichukua muda gani na majibu yako ya dodoso fupi. Hatutaandika jina lako, ni namba
tu kama P1. Tafadhali tumia maelezo ya kubuni tutakayokupa, si yako mwenyewe. Unaweza kuacha
wakati wowote. Je, uko tayari?"

## Tasks

Read each task aloud, start the stopwatch, and do **not** help. If the person is stuck for 2 minutes,
help and mark the task `partly`. Record `yes`, `partly` or `no` and the seconds.

| # | Role | Task (read aloud) |
|---|---|---|
| t1 | Complainant | "You paid your advocate KSh 80,000 in October for a land transfer. You have no receipt and he has stopped answering. File a complaint with the Advocates Complaints Commission." |
| t2 | Complainant | "Check that the Commission has your complaint exactly as you filed it." (the receipt check) |
| t3 | Officer | "A new complaint has arrived. Decide its category and urgency, and whether anything is missing." Time from opening the complaint to saving the triage. |
| t4 | Officer | "Ask the complainant for the missing information." |
| t5 | Complainant | "The Commission has asked you something. Answer it." |
| manual | Officer | Before t3, hand them the paper complaint: "Read this and write down its category, its urgency and anything missing." Time it. (Counterbalance: for half the officers do the manual one after t3, with a different complaint.) |

## After the tasks: the System Usability Scale

Ask each question; answer from 1 (strongly disagree) to 5 (strongly agree). Record the numbers in
`sus1` … `sus10`. (Brooke, 1996; free to use.)

1. I think that I would like to use this system frequently.
2. I found the system unnecessarily complex.
3. I thought the system was easy to use.
4. I think that I would need the support of a technical person to be able to use this system.
5. I found the various functions in this system were well integrated.
6. I thought there was too much inconsistency in this system.
7. I would imagine that most people would learn to use this system very quickly.
8. I found the system very cumbersome to use.
9. I felt very confident using the system.
10. I needed to learn a lot of things before I could get going with this system.

Then ask: "What was the most confusing thing?" and "What would you tell a friend about it?" Write
their words in `comments` (no names).

## Recording results

One row per participant in `research/user-study/results.csv`:
`participant` (P1, P2…), `role` (complainant or officer), `language` (en or sw), `device` (phone or
computer), then each task's `_success` and `_seconds`, `manual_triage_seconds`, `sus1`–`sus10`,
`comments`. Leave a cell empty if the task was not done by that person.

## Analyse and publish

```bash
npx tsx scripts/analyse-user-study.ts
git add research/user-study/results.csv evals/user-study.json
git commit -m "User study: N participants"
```

`/research` shows the SUS score with its interval and the task success rates (section 8), and the
impact estimate (section 7) switches from assumed to **measured** triage minutes automatically.

Fix the top one or two problems people hit, if they are quick, and say so in the pitch: "we tested
it with N people, they struggled with X, we fixed it."
