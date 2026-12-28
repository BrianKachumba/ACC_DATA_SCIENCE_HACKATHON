// What the agent may say. describe() writes an answer from the tools' results by code, for when
// the AI is unavailable. checkAnswer() reads the AI's own answer before the supervisor does: every
// number, date, case reference and officer in it must come from a tool result or the question, and
// it may not say that something was done, because the agent cannot do anything.
import type { StaffMember } from "./planner";
import type { Step } from "./tools";

type R = Record<string, unknown>;
const arr = (x: unknown) => (Array.isArray(x) ? (x as R[]) : []);
const plural = (n: unknown, w: string, many = `${w}s`) => `${n} ${Number(n) === 1 ? w : many}`;
const caseLine = (c: R) => `- ${c.reference}: ${String(c.category)}, ${c.urgency === "high" ? "urgent, " : ""}${c.due}, ${c.officer}`;

export function describe(s: Step): string {
  const r = s.result as R;
  if (r.error) return String(r.error);
  if (r.note && !r.reads_as && !r.case && !r.days) return String(r.note);
  switch (s.tool) {
    case "office_today": {
      const first = arr(r.look_at_first);
      const extras = [
        Number(r.no_officer) && `${plural(r.no_officer, "case")} with no officer`,
        Number(r.no_action_for_over_14_days) && `${plural(r.no_action_for_over_14_days, "case")} with no action for over 14 days`,
        Number(r.waiting_for_you_to_close) && `${plural(r.waiting_for_you_to_close, "case")} waiting for you to close`,
        Number(r.letters_waiting_for_approval) && `${plural(r.letters_waiting_for_approval, "letter")} waiting for your approval`,
        Number(r.flagged_by_your_rules) && `${plural(r.flagged_by_your_rules, "case")} flagged by your rules`,
      ].filter(Boolean);
      return `${plural(r.open, "case")} open: ${r.overdue} overdue and ${r.due_in_7_days} due in the next 7 days.${extras.length ? ` Also ${extras.join(", ")}.` : ""}${first.length ? `\n\nLook at these first:\n${first.map(caseLine).join("\n")}` : ""}`;
    }
    case "count_cases": {
      const g = arr(r.groups);
      return r.groups ? `${plural(r.total, "case")} in total.\n${g.slice(0, 10).map((x) => `- ${x.name}: ${x.count}`).join("\n")}` : `${plural(r.total, "case")}.`;
    }
    case "list_cases":
      return Number(r.total) ? `${plural(r.total, "case")}${Number(r.total) > Number(r.shown) ? `, showing ${r.shown}` : ""}:\n${arr(r.cases).map(caseLine).join("\n")}` : "No cases match.";
    case "plan_work": {
      const ps = arr(r.plans);
      if (!ps.length) return "No plan keeps every rule.";
      const p = ps.find((x) => x.plan === r.best_plan) ?? ps[0];
      const away = r.away as R | undefined;
      const np = arr(p.not_placed);
      return `${away ? `${away.officer} is away from ${away.from} to ${away.to} and holds ${plural(r.cases_to_place, "open case")}. ` : `${plural(r.cases_to_place, "case")} to place. `}Plan ${p.plan} (${String(p.aim).toLowerCase()}) moves ${plural(p.cases_moved, "case")} and breaks no rule.${np.length ? ` ${plural(p.cases_not_placed, "case")} could not be placed: ${np.map((x) => `${x.reference} (${x.why})`).join("; ")}.` : ""}${r.late_cases_expected_if_nothing_moves !== undefined ? ` Expected late cases in the next ${r.days_ahead} days: ${p.late_cases_expected} with this plan, ${r.late_cases_expected_if_nothing_moves} if nothing moves.${r.moving_helps ? "" : " Moving cases is not expected to help, so you may prefer to leave them."}` : ""}\n${arr(p.load_after).map((l) => `- ${l.officer}: ${l.before} → ${l.after} of ${l.limit}`).join("\n")}`;
    }
    case "propose_plan":
      return "The plan is below for your approval. Nothing changes until you approve it.";
    case "forecast_deadlines": {
      const say = (x: R) => `about ${x.cases_late_average} of the cases on time today would finish late (likely ${x.cases_late_likely_range})`;
      const base = r.as_things_are as R;
      const no = r.away_and_no_plan as R | undefined;
      const ch = r.with_the_change as R | undefined;
      return `Over the next ${r.days} days, as things are, ${say(base)}.${no ? ` With the absence and no plan, ${say(no)}.` : ""}${ch ? ` With this change (${r.change}), ${say(ch)}.` : ""}${Number(r.already_overdue) ? ` ${plural(r.already_overdue, "case")} ${Number(r.already_overdue) === 1 ? "is" : "are"} already overdue.` : ""}\nBased on ${r.runs} simulated runs and assumptions: ${r.assumptions}.`;
    }
    case "find_patterns": {
      const a = arr(r.advocates_named_repeatedly);
      const o = arr(r.similar_stories_other_advocates);
      return `${a.length ? `In the last ${r.days} days, ${plural(a.length, "advocate was", "advocates were")} named repeatedly:\n${a.map((x) => `- ${x.advocate_number}: ${x.complaints} complaints${x.unusual ? ", more than chance would explain" : ", which could be chance"}${Number(x.telling_a_similar_story) ? `; ${x.telling_a_similar_story} tell a similar story` : ""}`).join("\n")}` : `No advocate was named repeatedly in the last ${r.days} days.`}${o.length ? `\n\nSimilar stories about different advocates:\n${o.map((x) => `- ${(x.references as string[]).join(" and ")}`).join("\n")}` : ""}\n\nThese are complaints received, not findings.`;
    }
    case "check_case": {
      const c = r.case as R;
      const miss = r.missing as string[];
      const near = arr(r.most_similar_finished_cases);
      return `${c.reference} (${c.status}, ${c.officer}): ${miss.length ? `not done yet:\n${miss.map((m) => `- ${m}`).join("\n")}` : "every step is done."}${near.length ? `\n\nThe most similar finished cases: ${near.map((x) => `${x.reference} (${String(x.outcome).toLowerCase()})`).join(", ")}.` : ""}${r.note ? ` ${r.note}` : ""}`;
    }
    case "send_back":
      return `Ready to send ${r.reference} back. Approve it below and the officer will see your reason.`;
    case "make_rule":
      return `The rule reads: “${r.reads_as}” Today it would apply to ${plural(r.applies_today_to, "open case")}.${(r.cannot_enforce as string[] | undefined)?.length ? ` I can't enforce: ${(r.cannot_enforce as string[]).join("; ")}.` : ""} Approve it below to switch it on.`;
    case "quarter_report":
      return `${r.period}: ${r.received} received, ${r.finished} finished (${r.resolved} resolved, ${r.referred} referred), ${r.open_at_the_end} open at the end.${r.median_days_to_finish != null ? ` Half the finished cases took ${r.median_days_to_finish} days or less.` : ""}\n${arr(r.by_category).map((x) => `- ${x.name}: ${x.count}`).join("\n")}`;
    default:
      return "";
  }
}

export const NOTHING = "I can help with the caseload: what needs attention, sharing out work, deadline risk, patterns, checking a case before you close it, office rules and quarterly numbers. Try one of the examples.";
export const NO_JUDGING = "I don't rank, score or judge officers. I can show how open cases are shared out, who is on leave, and which cases need attention.";
export const describeAll = (steps: Step[]) => (steps.length ? steps.map(describe).filter(Boolean).join("\n\n") : NOTHING);

const WORDS: Record<string, string> = { zero: "0", none: "0", one: "1", two: "2", three: "3", four: "4", five: "5", six: "6", seven: "7", eight: "8", nine: "9", ten: "10", eleven: "11", twelve: "12" };
const MONTH = "january february march april may june july august september october november december".split(" ");
/** Every number in a text. Dates become year, month and day; small number words count as numbers. */
export function numbersIn(t: string): string[] {
  const s = t.toLowerCase().replace(/acc-\d{4}-\d+/g, " ").replace(/\b(?:lsk|demo|p\.?\d+)\/[\w/]+/g, " ");
  const words = [...s.matchAll(/\b(zero|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve)\b/g)].map((m) => WORDS[m[1]]);
  const digits = [...s.matchAll(/\d[\d,]*(?:\.\d+)?/g)].map((m) => String(Number(m[0].replace(/,/g, ""))));
  return [...new Set([...digits, ...words])];
}

const DONE = /\b(?:i|we)(?:'ve| have)? (?:now |already |just )?(?:reassigned|moved|assigned|sent|closed|approved|applied|updated|changed|switched on|activated|created|informed|notified|emailed)\b|\b(?:has|have) (?:now |already )?been (?:reassigned|moved|sent back|closed|approved|applied|switched on|activated|notified)\b/i;
const SCORING = /\b(?:best|worst|slowest|fastest|laziest|weakest|strongest|top|poor|under-?perform\w*|most productive|least productive) (?:officer|performer|staff)|\bofficer (?:performance|ranking|score)|\b(?:is|are) (?:under-?performing|too slow|lazy)\b/i;

export type AnswerProblem = { kind: "number" | "reference" | "name" | "done" | "scoring" | "finding" | "code word" | "empty"; text: string };

/** Names from inside the program (away_now, `plan_work`) mean nothing to a supervisor. */
const CODE_WORD = /`[^`\n]*`|\b[a-z]+(?:_[a-z]+)+\b/g;

/** Leaves out the lines and sentences that contain a code word. */
export const withoutCodeWords = (t: string) =>
  t
    .split("\n")
    .map((line) => (line.match(CODE_WORD) ? line.split(/(?<=[.!?;])\s+/).filter((x) => !x.match(CODE_WORD)).join(" ") : line))
    .join("\n")
    .replace(/\n[^\n]*:\s*$/, "")
    .replace(/\n{3,}/g, "\n\n")
    .trim()
    .replace(/;$/, ".");

export function checkAnswer(answer: string, question: string, steps: Step[], staff: Pick<StaffMember, "name">[], today: string): AnswerProblem[] {
  const out: AnswerProblem[] = [];
  if (answer.trim().length < 5) return [{ kind: "empty", text: "" }];
  const data = JSON.stringify(steps.map((s) => [s.args, s.result]));
  const known = new Set([...numbersIn(data), ...numbersIn(question), ...numbersIn(today)]);
  // Dates are written as words: "4 January 2027" needs 2027-01-04 in the data.
  for (const m of data.matchAll(/(\d{4})-(\d{2})(?:-(\d{2}))?/g)) [m[1], m[2], m[3]].forEach((x) => x && known.add(String(Number(x))));
  // A count of what the tools returned ("three cases are listed") is the tools' own number.
  for (const s of steps) for (const v of Object.values(s.result)) if (Array.isArray(v)) known.add(String(v.length));
  // List numbering is not a claim.
  const body = answer.replace(/^\s*\d{1,2}[.)]\s+/gm, "");
  for (const n of numbersIn(body)) if (!known.has(n) && n !== "0") out.push({ kind: "number", text: n });
  const refs = new Set([...data.matchAll(/ACC-\d{4}-\d+/gi), ...question.matchAll(/ACC-\d{4}-\d+/gi)].map((m) => m[0].toUpperCase()));
  for (const m of answer.matchAll(/ACC-\d{4}-\d+/gi)) if (!refs.has(m[0].toUpperCase())) out.push({ kind: "reference", text: m[0] });
  const names = new Set(staff.flatMap((s) => s.name.split(/\s+/)));
  for (const m of answer.matchAll(/\b(?:Officer|Supervisor)\s+([A-Z][a-z]+)/g)) if (!names.has(m[1])) out.push({ kind: "name", text: m[0] });
  const done = answer.match(DONE);
  if (done) out.push({ kind: "done", text: done[0] });
  const sc = answer.match(SCORING);
  if (sc) out.push({ kind: "scoring", text: sc[0] });
  for (const m of answer.matchAll(CODE_WORD)) if (!question.includes(m[0])) out.push({ kind: "code word", text: m[0] });
  return out;
}
export { MONTH };
