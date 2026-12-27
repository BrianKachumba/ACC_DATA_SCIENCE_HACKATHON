# Backup demo video: script and recording steps

A recorded run of the HakiLens demo, to play if the internet or the free AI fails on stage. Aim for
**about 4 minutes**: judges remember a short, calm video better than a long one. Every person and case in it
is fictional (demo data).

## Before you record (once)

1. **Reset the demo data:** `npm run seed`. It deletes the demo accounts and creates fresh ones.
2. **Make AI answers repeatable:** set `AI_RESPONSE_CACHE_HOURS=24` in Vercel and redeploy. Do each AI step
   once as a rehearsal. When you record, the same request returns the same answer instantly, with no waiting
   and no free-tier limit.
3. **Use a clean browser window:** a new Chrome profile or a guest window, at 1920 × 1080 and 110% zoom, with no
   bookmarks bar and notifications off. Log each account in once beforehand, so you can switch tabs instead of
   typing passwords on camera.
4. **Recorder:** OBS Studio is free (obsproject.com). Record the browser window at 1080p and 30 frames per
   second, with your microphone on. Record each scene as its own clip, so a mistake costs one scene, not the
   whole take.
5. **Optional, if those pull requests are merged:** turn on the SMS sandbox and open the Africa's Talking phone
   simulator with +254700000002 in a second window (scene 6). Make an advocate reply link for Kiprono's
   complaint beforehand, so the reply page is ready (scene 5).

## The scenes

Say the words in quotes, roughly. Do the steps in italics.

### 1. The problem (20 seconds) — home page, logged out
"People in Kenya often can't tell whether their advocate's advice is normal or a problem, and the Advocates
Complaints Commission receives complaints that are hard to act on. HakiLens helps both sides. It never judges
an advocate."

### 2. How we tested the AI (30 seconds) — `/evals`
*Scroll slowly through the headline numbers, then open one case.*
"Before any feature: how we know it works. 325 test items, 64 of them held back for one final run, each rate
with a 95% interval. We tested the checker itself on 60 planted answers, half of them with faults we put there on purpose. Here is a real answer
the judge marked."

### 3. A complainant gets an informed second opinion (60 seconds) — Wanjiru
*Open her case, then the Advocate advice entry, then Analyse this advice.*
"Wanjiru's advocate told her to agree to an adjournment and not to get a surveyor. HakiLens explains what that
may mean in the short and long term, gives other options and questions to ask, and cites the Advocates Act,
here. It doesn't say the advocate is wrong."
*Open a cited section, then Eleza kwa Kiswahili rahisi (if pull request 10 is merged).*
"Every law quote can be explained in plain Kiswahili, and the original text stays as the authority."
*Open the Gaps to raise tab.*
"These gaps come from fixed rules, not AI."

### 4. Filing a complaint the ACC can act on (45 seconds) — Otieno
*Prepare a complaint, then Draft my complaint, then show the chronology, then Submit.*
"Otieno paid 80,000 shillings in cash and got no receipt. HakiLens turns his timeline into a dated, factual
complaint, with 'the complainant states', not accusations. He submits it and gets a reference number."

### 5. The ACC officer (60 seconds) — Officer Achieng
*Open the queue, then Otieno's complaint, then AI triage, then Similar.*
"The officer sees it in the queue with an AI triage marked as a suggestion for human review, and other
complaints that name the same advocate."
*Back on the queue: New intake, then Load a demo email, then Draft with AI, then tap an evidence chip.*
"Most complaints still arrive by email or letter. The officer pastes the email, and every fact links to the
exact words it came from."
*Open Messages, then To the advocate: enter 0700000099 and your email, tick the secure link, Send.*
"The officer messages the advocate once: it goes by SMS and email, with a private link to read the complaint and
respond. Every delivery is recorded. It is fair to both sides."
*Show the simulator phone and the email arriving, then the Advocate reply tab.*

### 5b. The officer's tools (45 seconds) — Officer Achieng, Kiprono's complaint
*Brief tab, then click a fact number.*
"One page with both sides. Every sentence points to the fact it came from; if it can't, the officer never sees it."
*Messages, To the advocate, Draft a letter from the file. Type "You stole this money."*
"The letter is checked against the file. A wrong amount, a promise or a verdict, and it can't be sent."

### 5c. The supervisor's agent (45 seconds) — Supervisor Wekesa
*Assistant: type "Achieng is on leave for two weeks", then Approve.*
"The supervisor gets an agent. It works out who can take each case: no conflict of interest, the right language, nobody
overloaded. It proposes, and she approves. If the AI is down, the same page runs on rules."

### 6. Oversight, with numbers (45 seconds) — Supervisor Wekesa
*Open the warning at the top of the queue and point at "Statistically unusual volume".*
"Three complaints about one advocate in 90 days: a Poisson test says that is unusual for 20,000 advocates. Two
would not be. Still complaints received, never findings."
*Analytics: scroll to Emerging issues, then the queue simulation; drag the review-hours slider down.*
"Complaints grouped by what they say, so a new problem shows before a category exists. And what triage changes:
at the ACC's real rate of 147 complaints a quarter, when officers are stretched, urgent complaints reach someone
days sooner. Others wait a little longer, and we show that too."
*Show the simulator phone with the status texts.*
"Complainants without a smartphone get a text whenever their complaint moves."

### 6b. The data science (30 seconds) — `/research`
*Scroll: triage table, distress table.*
"Every model is beaten against something simpler, on cases it never saw. The trained distress classifier raised
the catch on held-back messages from 9 of 18 to 13 of 18 with no extra false alarms; when the AI quota runs out, a
word model we trained keeps triage going."

### 7. Close (15 seconds) — home page
"HakiLens: legal information, not legal advice. Every legal statement cites a source or says it found none,
and a person, not the AI, makes every decision."

## After recording

- Put the clips together in order. Shotcut and DaVinci Resolve are both free. Add a 2-second title card at the
  start: "HakiLens · recorded demo · fictional data".
- Export as MP4, 1080p. Keep one copy on your laptop and one on a USB stick, and test that it plays with the
  Wi-Fi off.
- Set `AI_RESPONSE_CACHE_HOURS` back to `0` afterwards if you want live answers again.
