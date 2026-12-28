// POST { question }: ask the supervisor's agent. Every run is saved with its steps, and any change
// it prepares is saved as a proposal that waits for approval.
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody, requireApiRole, writeAudit, ApiError } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { enforceRateLimit, logAi, openai } from "@/lib/ai/client";
import { aiBudget, aiSettings, firstAnswer } from "@/lib/ai/provider";
import { env } from "@/lib/env";
import { answerWithRules, runAgent, type AgentResult, type Complete } from "@/lib/office/agent";
import { loadOffice } from "@/lib/office/load";

const Body = z.object({ question: z.string().trim().min(2).max(600) });

/** One question takes two or three AI calls. Once the main model has been slow, the rest go to the backup. */
function completer(): Complete {
  let main = env.modelMain();
  let backup: string | undefined = process.env.AI_FALLBACK_MODEL || undefined;
  const effort = aiSettings().reasoningEffort;
  return async (messages, tools, timeoutMs) => {
    const { value, model } = await firstAnswer(
      { main, backup },
      async (m, timeout, signal) => {
        const r = await openai().chat.completions.create({ model: m, temperature: 0.1, messages, tools, tool_choice: "auto", ...(effort ? { reasoning_effort: effort as "low" } : {}) }, { timeout, signal, maxRetries: 0 });
        const message = r.choices[0]?.message;
        if (!message) throw new Error("The AI returned nothing.");
        return message;
      },
      { totalMs: timeoutMs, headStartMs: aiBudget().headStartMs },
    );
    if (model !== main) {
      main = model;
      backup = undefined;
    }
    return { message: value, model };
  };
}

export async function POST(req: Request) {
  try {
    const { user } = await requireApiRole(["supervisor"]);
    const { question } = await parseBody(req, Body);
    const state = await loadOffice();
    if (!state.ready) throw new ApiError(503, "The assistant's tables are not in the database yet. Apply migration 0015_staff_tools.sql in Supabase.");
    const started = Date.now();
    let r: AgentResult;
    try {
      await enforceRateLimit(user.id);
      r = await runAgent(question, state, completer());
    } catch (e) {
      // Out of quota, over the hourly limit or the provider is down: the rules still answer.
      console.error("agent: using the rules", (e as Error).message);
      r = answerWithRules(question, state);
    }
    const latency = Date.now() - started;
    if (r.model) await logAi({ userId: user.id, feature: "supervisor_agent", model: r.model, input: question, output: { answer: r.answer, tools: r.steps.map((s) => s.tool) }, latency, flagged: r.problems.length > 0 });

    const db = createAdminClient();
    const { data: run, error } = await db.from("agent_runs").insert({ user_id: user.id, question, answer: r.answer, made_by: r.made_by, model: r.model, steps: r.steps, problems: r.problems, latency_ms: latency } as never).select("id").single();
    if (error) throw error;
    const runId = (run as { id: string }).id;
    let proposals: unknown[] = [];
    if (r.proposals.length) {
      const res = await db.from("agent_proposals").insert(r.proposals.map((p) => ({ run_id: runId, kind: p.kind, title: p.title, detail: p.detail, payload: p.payload })) as never).select("id, kind, title, detail, payload, status, outcome, created_at");
      if (res.error) throw res.error;
      proposals = res.data ?? [];
    }
    await writeAudit(req, user.id, "agent_asked", "agent_run", runId);
    return NextResponse.json({ id: runId, question, answer: r.answer, made_by: r.made_by, model: r.model, steps: r.steps.map((s) => ({ tool: s.tool, args: s.args, result: s.result })), problems: r.problems, proposals });
  } catch (e) {
    return handleError(e);
  }
}
export const maxDuration = 60;
