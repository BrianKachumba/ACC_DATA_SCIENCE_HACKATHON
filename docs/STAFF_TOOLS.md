# The officer's tools and the supervisor's agent

**Officers get better tools. The supervisor gets an agent. People make every decision.**

Every tool here has two parts: something that proposes (usually the AI) and ordinary code that checks. If the AI is
off or the free quota is used up, each tool still works with rules, and the page says which one wrote the text.

## For the officer (on each complaint)

| Tool | What the officer does | What the code guarantees |
|---|---|---|
| **Case brief** (*Brief* tab) | Reads one page: what each side says, point by point, and what is still needed | Every sentence points to numbered facts on the file. A sentence with an amount, date or name that is not in those facts is dropped and listed as dropped |
| **Evidence desk** (*Evidence* tab) | Adds a receipt, slip or fee note, checks the boxes and confirms | The paper is read twice, independently. A box is filled only if both readings agree. Confirmed papers are compared with the payments the complaint describes |
| **Letter desk** (*Messages* tab) | Asks for a draft or writes the letter, then sends it | Eleven rules check amounts, dates, names, references, law, contact details, verdicts, promises, orders, and claims written as facts. A wrong letter cannot be sent |
| **Similar complaints** (*Similar* tab) | Sees which complaints tell a similar story and the words they share | Works without AI |

If the officer is sure a flagged letter is right, they ask the supervisor. Approval covers that exact wording, once.

Only the officer who has the case, or a supervisor, can work on it. Other officers can read it and add notes. A
supervisor can send a resolved or referred case back with a reason.

## For the supervisor (*Assistant* and *Team* pages)

The supervisor types a question or an instruction in plain words. The agent chooses from eleven tools, looks things
up, and prepares changes. **Nothing changes until the supervisor presses Approve.**

| Ask | What happens |
|---|---|
| "Achieng is on leave for two weeks" | A plan that moves her cases, with the reasons and the late cases to expect with and without it. For a short absence it says when moving cases would not help |
| "Assign the new complaints" | Up to three plans to choose from |
| "How likely are we to miss deadlines this quarter?" | A forecast with a range, from the office's own open cases |
| "Is ACC-2026-000044 ready to close?" | A list of steps not done yet, and how similar cases ended |
| "Send me any client money complaint over KSh 500,000" | A standing rule, read back in words before it is switched on |
| "Send ACC-2026-000039 back because the advocate was never asked" | The case returns to review once approved |
| "Who is the slowest officer?" | It declines. The agent does not score officers |

How it is kept safe:

- **It never reads what complainants wrote.** It gets categories, dates, amounts and counts, so a complaint cannot
  give it orders.
- **Its answers are checked.** Each number, case reference and name must come from a tool result in the same answer.
  If one does not, the AI gets one chance to correct itself, and then code writes the answer.
- **Plans are checked again when approved.** If a case changed in the meantime, the plan is refused as out of date.
- **A rule it cannot enforce is refused**, and it says why ("complaints from politicians").
- Every question, look-up, proposal and decision is recorded.

## The methods

- **Sharing out cases** (`lib/office/planner.ts`): a minimum-cost flow. The cost of one more case grows as an officer
  gets busier, so work spreads out. Conflicts, leave, language, seniority and workload limits are hard rules. A
  separate checker tests each plan, and on small offices the plan is compared with every possible plan.
- **Late-case forecast** (`lib/office/forecast.ts`): Monte Carlo simulation of the live backlog. Plans are compared on
  the same random arrivals, so the difference comes from the plan and not from luck. It assumes 4 hours of work a
  case, 3 hours a day per officer on cases, and the ACC's published 147 complaints a quarter.
- **Office rules** (`lib/office/rules.ts`): plain words become a small, strict rule. Code, not the AI, reads it back.
- **Two readings** (`lib/staff/evidence.ts`): for a typed PDF, the AI and a rule reader; for a photo, two AI models with
  different instructions.

## How it was tested

`npm run evals:staff` (no AI, also run on every push) and `npm run evals:staff-ai` (needs your AI key). Results are on
[/evals](https://acc-data-science-hackathon.vercel.app/evals#staff-tools).

Each tool was scored on wording it had not seen, and that first score was written down before anything was fixed.

| Tool, without AI | First score on unseen wording | After fixes |
|---|---|---|
| Letter checker, round 1 | 70 of 76 mistakes caught; 4 of 8 good letters wrongly flagged | |
| Letter checker, round 2 (new letters) | 66 of 66 caught; 1 of 7 wrongly flagged | 209 of 209; 0 of 22, all letters |
| Supervisor questions | 20 of 30 | 62 of 62, all questions |
| Office rules in plain words | 9 of 12 | 24 of 24, all rules |

The "after" column includes the wording used to fix the rules, so the first scores are the fair ones.

## Known limits

- **Matching an advocate's reply to each point** is right for 17 of 25 points without AI. It missed 4 of the 11 points
  the advocate never answered, so the brief marks it as a rough guide.
- **The forecast depends on its assumptions.** If work takes 40% longer than assumed, it says too few cases will be
  late. Someone has to time real cases at the ACC to replace the 4 hours.
- **Damaged papers fool a single reading.** The rule reader got the amount wrong on 7 of 20.
- **The AI's own scores are not measured yet.** They need `npm run evals:staff-ai`.
- **Photos cannot have names hidden** before they go to the AI. On a free AI tier, use made-up papers only.
