// The supervisor's agent: the AI chooses tools, code runs them, and code checks what it says.
//
// The loop is short on purpose (at most 6 rounds inside one time budget). Tool arguments are
// validated, results contain no complaint text, and nothing here can write to a complaint: a
// change becomes a proposal the supervisor approves. The final answer is compared with the tool
// results; if a number, reference or name is not in them, or it claims something was done, the AI
// gets one chance to correct it, and then the answer is written by code instead. If the AI is
// unavailable, the rule-based router answers the common questions.
import type OpenAI from "openai";
import { z } from "zod";
import { supervisorAgentPrompt } from "@/lib/ai/prompts";
import { findBannedPhrases } from "@/lib/ai/safety";
import { checkAnswer, describeAll, type AnswerProblem, NO_JUDGING, withoutCodeWords } from "./answer";
import { COUNTY_NAMES, parseRuleText } from "./rules";
import { route, JUDGES_PEOPLE } from "./router";
import type { OfficeState } from "./state";
import { TOOLS, newContext, runTool, type Proposal, type Step } from "./tools";

export type AgentResult = { answer: string; made_by: "ai" | "rules"; model: string | null; steps: Step[]; proposals: Proposal[]; problems: AnswerProblem[]; rounds: number };
/** One chat completion. Passed in so the app, the evaluation and the tests can each supply their own. */
export type Complete = (messages: OpenAI.Chat.ChatCompletionMessageParam[], tools: OpenAI.Chat.ChatCompletionTool[], timeoutMs: number) => Promise<{ message: OpenAI.Chat.ChatCompletionMessage; model: string }>;

export const TOOL_SPECS: OpenAI.Chat.ChatCompletionTool[] = Object.entries(TOOLS).map(([name, t]) => {
  const { $schema: _s, ...parameters } = z.toJSONSchema(t.input as z.ZodTypeAny, { io: "input" }) as Record<string, unknown>;
  void _s;
  return { type: "function" as const, function: { name, description: t.description, parameters } };
});

const MAX_ROUNDS = 6;
export function answerWithRules(question: string, state: OfficeState): AgentResult {
  const cx = newContext(state);
  const calls = route(question, { staff: state.staff, counties: COUNTY_NAMES, today: state.today });
  const steps = calls.map((c) => runTool(c.tool, c.args, cx)).filter((s, i, all) => !(s.result.error && all.slice(0, i).some((x) => x.result.error)));
  const cannot = steps.length || question.trim().endsWith("?") ? [] : parseRuleText(question).cannot;
  const answer = !steps.length && JUDGES_PEOPLE.test(question) ? NO_JUDGING : cannot.length ? `I can't set a rule for ${cannot.join(" or ")}. A rule can look at the category, amount, county, urgency, language, how the complaint arrived, repeat advocates and due dates, and can show a case to you, keep it for a senior officer, or have you approve its letters or its outcome.` : describeAll(steps);
  return { answer, made_by: "rules", model: null, steps, proposals: cx.proposals, problems: [], rounds: 0 };
}

export async function runAgent(question: string, state: OfficeState, complete: Complete, budgetMs = 45_000): Promise<AgentResult> {
  const started = Date.now();
  const cx = newContext(state);
  const steps: Step[] = [];
  const weekday = new Date(`${state.today}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", timeZone: "UTC" });
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: supervisorAgentPrompt(state.today, weekday, state.staff.filter((s) => s.role === "officer").map((s) => s.name)) },
    { role: "user", content: question },
  ];
  let model: string | null = null;
  let problems: AnswerProblem[] = [];
  let retried = false;
  let round = 0;
  try {
    for (; round < MAX_ROUNDS; round++) {
      const left = budgetMs - (Date.now() - started);
      if (left < 4000) break;
      const r = await complete(messages, TOOL_SPECS, left);
      model = r.model;
      const calls = (r.message.tool_calls ?? []).filter((c) => c.type === "function");
      if (calls.length) {
        messages.push(r.message);
        for (const c of calls.slice(0, 4)) {
          let args: unknown = {};
          try {
            args = JSON.parse(c.function.arguments || "{}");
          } catch {
            /* invalid JSON is reported by runTool as details that do not fit */
            args = { invalid: true };
          }
          const s = runTool(c.function.name, args, cx);
          steps.push(s);
          messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify(s.result) });
        }
        for (const c of calls.slice(4)) messages.push({ role: "tool", tool_call_id: c.id, content: JSON.stringify({ error: "Too many tools at once." }) });
        continue;
      }
      const answer = (r.message.content ?? "").trim();
      const found = [...checkAnswer(answer, question, steps, state.staff, state.today), ...findBannedPhrases(answer).map((text) => ({ kind: "finding" as const, text }))];
      if (!found.length) return { answer, made_by: "ai", model, steps, proposals: cx.proposals, problems, rounds: round + 1 };
      problems = found as AnswerProblem[];
      if (retried) {
        // Only the wording is wrong: keep the answer without those sentences.
        const plain = found.every((f) => f.kind === "code word") ? withoutCodeWords(answer) : "";
        if (plain.length > 20) return { answer: plain, made_by: "ai", model, steps, proposals: cx.proposals, problems, rounds: round + 1 };
        break;
      }
      retried = true;
      messages.push({ role: "assistant", content: answer || "(empty)" }, { role: "user", content: `Your answer has things the tools did not give you, or says something you may not say: ${found.map((f) => `${f.kind} "${f.text}"`).join(", ")}. Write it again using only the tools' results. Nothing has been changed; proposals wait for approval.` });
    }
  } catch (e) {
    if (!steps.length) throw e;
  }
  // The tools' results are still good: code writes the answer from them.
  if (!steps.length) return { ...answerWithRules(question, state), problems };
  return { answer: describeAll(steps), made_by: "rules", model, steps, proposals: cx.proposals, problems, rounds: round };
}
