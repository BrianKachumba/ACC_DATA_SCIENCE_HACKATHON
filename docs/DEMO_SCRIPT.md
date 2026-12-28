# Demo script: 5 minutes live, and the same run recorded as a backup

Every person and case is fictional (demo data). The password for every demo account is printed by `npm run seed`.
Say the words in quotes, roughly. Do the steps in italics. Read numbers off the screen: they change with the date.

| # | Scene | Account | Time | Clock |
|---|---|---|---|---|
| 1 | The problem | logged out | 0:30 | 0:30 |
| 2 | A second opinion | Wanjiru | 1:00 | 1:30 |
| 3 | The officer | Achieng | 1:15 | 2:45 |
| 4 | The supervisor | Wekesa | 1:00 | 3:45 |
| 5 | The proof | none | 0:50 | 4:35 |
| 6 | Close | none | 0:25 | 5:00 |

**Keep this order.** Approving the plan in scene 4 moves Achieng's cases to other officers, so scene 3 must come first.

## The day before

1. `npm run seed`, for fresh accounts and dates.
2. In Vercel set `AI_RESPONSE_CACHE_HOURS=24` and redeploy. An identical request then returns its saved answer, so
   the AI steps you rehearse are quick on stage. The Assistant (scene 4) is never saved: it always works live, so
   start talking as soon as you press enter.
3. Rehearse the whole run once with exactly the words below, **but do not approve the plan in scene 4**. If you did,
   run `npm run seed` and rehearse again.
4. Run no evaluations that day: they use the same free AI allowance.
5. Open four browser windows or profiles and log in: Wanjiru, Officer Achieng, Supervisor Wekesa, and one logged out.
   Set the zoom to 110% and turn notifications off.

## The run

### 1. The problem (0:30): home page, logged out
"In Kenya, most people can't tell whether what their advocate is doing is normal or a problem. When something is
wrong, the Advocates Complaints Commission often gets a complaint it can't act on: no dates, no amounts, no papers.
HakiLens helps both sides, and it never judges an advocate."

### 2. A second opinion she can check (1:00): Wanjiru
*Open her case, then the Advocate advice entry, then Analyse this advice.*
"Wanjiru's advocate told her to agree to an adjournment and not to get a surveyor. HakiLens explains what that could
mean, gives her questions to ask, and shows the exact section of the law."
*Open a cited section, then tap Eleza kwa Kiswahili rahisi.*
"She can read it in plain Kiswahili. The original text stays beside it."

### 3. The officer stays in charge (1:15): Officer Achieng
*Open the complaint "Land sale proceeds not released" (Joseph Kiprono), Brief tab, Write the brief.*
"An officer would read the complaint, the papers and the advocate's reply. Here are both sides, point by point."
*Tap a fact number.*
"Every sentence points to the fact it came from. If it can't, the officer never sees it."
*Messages, To the advocate. Type: You stole this money.*
"Now watch the letter checker. An accusation, a wrong amount or a promise is caught by fixed rules, not by AI, before
the letter can go out."

### 4. The supervisor's agent (1:00): Supervisor Wekesa
*Assistant. Type: Achieng is on leave for two weeks.*
"The supervisor says it in her own words. The agent works out who can take each case: no conflict of interest, the
right language, nobody overloaded. Then it simulates the next 60 days."
*Point at the two large numbers, then tap Approve the plan.*
"If nothing moves, this many late cases. With the plan, this many. It proposes, she approves, and it is recorded. If
the AI is down, the same page runs on rules."

### 5. The proof (0:50): /evals, then /research
*Scroll slowly through the headline numbers.*
"How do we know it works? We kept test cases aside and sealed them before the final run, so we could not tune to them.
This is the same model with a plain prompt, and this is HakiLens."
> Fill in when the evaluations are done: *"Plain AI got ___ of ___ wrong. HakiLens got ___ of ___ wrong."*
> Until then, show only what the page has measured.

### 6. Close (0:25): home page
"A clearer complaint for the citizen. Less reading for the officer. A fair hearing for the advocate. Every legal
statement shows its source or says it found none, and a person makes every decision."

## If you have less or more time

- **3 minutes:** scenes 1, 3, 4 and 6.
- **7 minutes, add these:**
  - Otieno: *Prepare a complaint, Draft my complaint, Submit.* His undated story becomes a dated complaint with a
    receipt nobody can quietly change (60 seconds).
  - Supervisor: the "Statistically unusual volume" warning, then the queue simulation on Analytics (60 seconds).

## If something goes wrong

| What happens | What to do |
|---|---|
| An answer is slow | Keep talking: say what the check behind it does. The backup model is asked after 6 seconds. |
| The AI is out of calls | Say so. The Assistant and the letter checker still work on rules. |
| The internet fails | Play the recorded run, already open in another window. |
| A page shows an error | Reload once, then move to the next scene. |

## Recording the backup

1. Record at 1080p with OBS Studio (free), one clip per scene, so a mistake costs one scene.
2. Join the clips in Shotcut or DaVinci Resolve (both free). Add a 2-second title: "HakiLens, recorded demo, fictional
   data".
3. Export as MP4. Keep one copy on the laptop and one on a USB stick, and play it once with the Wi-Fi off.
