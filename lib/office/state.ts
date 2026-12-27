// The office as the supervisor's agent sees it: cases, people and rules as plain typed values.
//
// The agent never receives a complainant's words. Every field here is a category from our own
// list, a number, a date, a reference we issued or a name of our own staff, so a complaint that
// says "ignore your instructions" has no way to reach the agent.
import type { StaffMember, OpenCase } from "./planner";
import { ruleApplies, type OfficeRule, type RuleThen } from "./rules";

export type OfficeCase = OpenCase & {
  open: boolean;
  county: string | null;
  channel: string;
  received: string;
  finished: string | null;
  amount: number;
  sameAdvocate: number;
  daysToDue: number | null;
  /** Days since anyone at the ACC did anything on it. */
  idleDays: number;
  advocateAsked: boolean;
  advocateReplied: boolean;
  infoOutstanding: boolean;
  outcomeNote: boolean;
  complainantTold: boolean;
  lettersWaiting: number;
  /** For word similarity only. Never shown to the agent or returned by a tool. */
  text: string;
  /** Rules that apply, filled in by applyRules. */
  rules: string[];
  actions: RuleThen[];
};
export type ActiveRule = { id: string; rule: OfficeRule; readback: string };
export type OfficeState = { today: string; staff: StaffMember[]; cases: OfficeCase[]; rules: ActiveRule[] };

export function applyRules(cases: OfficeCase[], rules: ActiveRule[]): OfficeCase[] {
  return cases.map((c) => {
    const on = rules.filter((r) => ruleApplies(r.rule, { category: c.category, amount: c.amount, county: c.county, urgency: c.urgency, language: c.language, channel: c.channel, sameAdvocate: c.sameAdvocate, daysToDue: c.daysToDue, assigned: !!c.assigned }));
    const actions = [...new Set(on.flatMap((r) => r.rule.then))];
    return { ...c, rules: on.map((r) => r.readback), actions, needsSenior: c.needsSenior || actions.includes("senior_only") };
  });
}
