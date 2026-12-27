// Does the supervisor's agent pick the right tool with the right details? The same questions
// score the rule-based router here (no AI, every commit) and the AI (scripts/evals-staff-ai.ts).
import { makeOffice, COUNTIES } from "./office-fixture";
import { route, type Call } from "@/lib/office/router";
import { findOfficer } from "@/lib/office/tools";

export type Question = { q: string; tools: string[]; args?: Record<string, unknown>; lang?: string };
export const FIXTURE = () => makeOffice(5);
/** Steps that only read are harmless extras; proposals and wrong first tools are not. */
const HARMLESS = new Set(["office_today", "count_cases", "list_cases", "forecast_deadlines", "find_patterns", "check_case"]);

export function scoreCalls(x: Question, calls: Call[]): { tool: boolean; args: boolean; why: string } {
  const st = FIXTURE();
  const names = calls.map((c) => c.tool as string);
  const tool = x.tools.length === 0 ? calls.length === 0 : x.tools.every((t) => names.includes(t)) && names.every((n) => x.tools.includes(n) || HARMLESS.has(n));
  if (!tool) return { tool, args: false, why: `wanted ${x.tools.join("+") || "nothing"}, got ${names.join("+") || "nothing"}` };
  const main = calls.find((c) => c.tool === x.tools[0]);
  for (const [k, v] of Object.entries(x.args ?? {})) {
    const g = main?.args[k];
    const ok = k === "officer" ? findOfficer(st.staff, String(g ?? ""))?.id === findOfficer(st.staff, String(v))?.id : typeof v === "object" ? JSON.stringify(v) === JSON.stringify(g) : String(g ?? "").toLowerCase() === String(v).toLowerCase();
    if (!ok) return { tool, args: false, why: `${k}: wanted ${JSON.stringify(v)}, got ${JSON.stringify(g)}` };
  }
  return { tool, args: true, why: "" };
}
export const routeFixture = (q: string) => {
  const st = FIXTURE();
  return route(q, { staff: st.staff, counties: COUNTIES, today: st.today });
};

// ---------- office rules in plain words ----------
import { parseRuleText, sameRule, type OfficeRule, type RuleDraft } from "@/lib/office/rules";
export type RuleQuestion = { text: string; rules: OfficeRule[]; cannot?: boolean };
/** Right only if every rule matches exactly, nothing extra is added, and the impossible is refused. */
export function scoreRule(x: RuleQuestion, got: RuleDraft = parseRuleText(x.text)): boolean {
  return got.rules.length === x.rules.length && x.rules.every((r) => got.rules.some((g) => sameRule(r, g))) && (!x.cannot || got.cannot.length > 0);
}

/** First and only scoring on the held-back wordings, before any of them was used to improve the rules. */
export const FIRST_SCORES = { questions: { n: 30, tool: 21, args: 20 }, rules: { n: 12, right: 9 }, date: "2026-12-27" };
