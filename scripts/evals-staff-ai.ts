// The AI half of the staff-tool evaluation. Needs your API key, so it runs on your computer:
//   npm run evals:staff-ai                      everything (about 120 AI calls)
//   npm run evals:staff-ai -- --only questions  one part: questions, rules, replies, letters or papers
//   npm run evals:staff-ai -- --split dev       leave the held-back wordings alone while changing prompts
// Finished items are saved as it goes (evals/runs/staff-ai.json), so if the free quota runs out,
// run the same command again tomorrow and it carries on. Results go to evals/staff-tools.json and /evals.
import { config } from "dotenv";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "fs";
import OpenAI from "openai";
import { z } from "zod";
import { schemaInstruction, PIPELINE_I_BRIEF, PIPELINE_J_LETTER, PIPELINE_K_READ_A, PIPELINE_K_READ_B } from "../lib/ai/prompts";
import { aiSettings, stripJsonFences } from "../lib/ai/provider";
import { redact, userData } from "../lib/ai/safety";
import { DEV_CASES, HOLDOUT_CASES, ROUND1_CASES } from "../lib/evals/letters-data";
import { buildPapers } from "../lib/evals/papers";
import type { ReplyCase } from "../lib/evals/replies";
import { cohensKappa, rate } from "../lib/evals/stats";
import { FIXTURE, scoreCalls, scoreRule, type Question, type RuleQuestion } from "../lib/evals/supervisor";
import { runAgent, type Complete } from "../lib/office/agent";
import type { OfficeRule } from "../lib/office/rules";
import type { Call } from "../lib/office/router";
import { BriefOutput, checkBrief, type Stance } from "../lib/staff/brief";
import { FIELDS, Reading, agree, fieldAgrees, ruleRead } from "../lib/staff/evidence";
import { AUTHOR_LABEL, buildLedger, type Fact } from "../lib/staff/ledger";
import { checkLetter } from "../lib/staff/letter-check";

config({ path: ".env.local" });
config();
const arg = (n: string) => {
  const i = process.argv.indexOf(`--${n}`);
  return i > 0 ? process.argv[i + 1] : undefined;
};
const ONLY = arg("only")?.split(",");
const SPLIT = arg("split");
const want = (p: string) => !ONLY || ONLY.includes(p);
const s = aiSettings();
if (!s.apiKey) {
  console.error("Set AI_API_KEY in .env.local first.");
  process.exit(1);
}
const ai = new OpenAI({ apiKey: s.apiKey, baseURL: s.baseURL, timeout: 60_000, maxRetries: 0 });
const MAIN = process.env.OPENAI_MODEL_MAIN || "gemini-3.5-flash";
const FAST = process.env.OPENAI_MODEL_FAST || "gemini-3.5-flash-lite";
const PAUSE = Number(process.env.EVAL_PAUSE_MS || 6500); // the free tier allows about 10 calls a minute

const STATE = "evals/runs/staff-ai.json";
mkdirSync("evals/runs", { recursive: true });
type Item = { ok: boolean; detail: string; extra?: Record<string, unknown> };
const state: Record<string, Item> = existsSync(STATE) ? JSON.parse(readFileSync(STATE, "utf8")) : {};
let calls = 0;
let last = 0;
class OutOfQuota extends Error {}

async function paced<T>(fn: () => Promise<T>): Promise<T> {
  for (let t = 0; ; t++) {
    const wait = last + PAUSE - Date.now();
    if (wait > 0) await new Promise((r) => setTimeout(r, wait));
    last = Date.now();
    calls++;
    try {
      return await fn();
    } catch (e) {
      const st = (e as { status?: number }).status;
      const daily = /per ?day|daily|PerDay/i.test(String((e as Error).message));
      if (st === 429 && (daily || t >= 3)) throw new OutOfQuota();
      if ((st === 429 || st === 503 || st === 500) && t < 4) {
        await new Promise((r) => setTimeout(r, 20_000 * (t + 1)));
        continue;
      }
      throw e;
    }
  }
}
async function json<T extends z.ZodTypeAny>(model: string, schema: T, system: string, user: string, image?: string): Promise<z.infer<T> | null> {
  const r = await paced(() =>
    ai.chat.completions.create({
      model,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system + schemaInstruction(z.toJSONSchema(schema)) },
        { role: "user", content: image ? [{ type: "text", text: user }, { type: "image_url", image_url: { url: image } }] : redact(user) },
      ],
      ...(s.reasoningEffort ? { reasoning_effort: s.reasoningEffort as "low" } : {}),
    }),
  );
  try {
    const p = schema.safeParse(JSON.parse(stripJsonFences(r.choices[0]?.message?.content ?? "")));
    return p.success ? p.data : null;
  } catch {
    return null;
  }
}
const complete: Complete = async (messages, tools) => {
  const r = await paced(() => ai.chat.completions.create({ model: MAIN, temperature: 0.1, messages, tools, tool_choice: "auto", ...(s.reasoningEffort ? { reasoning_effort: s.reasoningEffort as "low" } : {}) }));
  return { message: r.choices[0].message, model: MAIN };
};

async function each<T>(part: string, items: { id: string; split: string; x: T }[], run: (x: T) => Promise<Item>) {
  if (!want(part)) return;
  const todo = items.filter((i) => (!SPLIT || i.split === SPLIT) && !state[`${part}:${i.split}:${i.id}`]);
  for (const [n, i] of todo.entries()) {
    const r = await run(i.x);
    state[`${part}:${i.split}:${i.id}`] = r;
    writeFileSync(STATE, JSON.stringify(state, null, 1));
    console.log(`${r.ok ? "✓" : "✗"} ${part} ${i.split} [${n + 1}/${todo.length}] ${r.detail.slice(0, 140)}`);
  }
}
const load = <T,>(f: string): T[] => JSON.parse(readFileSync(`tests/ai-evals/${f}.json`, "utf8")) as T[];
const both = <T,>(name: string) => (["dev", "holdout"] as const).flatMap((split) => load<T>(`${name}-${split}`).map((x, i) => ({ id: String(i + 1), split, x })));
const facts = (l: Fact[]) => userData("facts_on_file", l.map((f) => ({ id: f.id, from: AUTHOR_LABEL[f.who], date: f.date, text: f.text })));

async function main() {
  await each<Question>("questions", both<Question>("supervisor"), async (x) => {
    const r = await runAgent(x.q, FIXTURE(), complete, 170_000);
    const sc = scoreCalls(x, r.steps.map((st) => ({ tool: st.tool, args: st.args }) as Call));
    return { ok: sc.args, detail: `${x.q} ${sc.why}`, extra: { tool: sc.tool, made_by: r.made_by, problems: r.problems.length, calls: r.rounds } };
  });
  await each<RuleQuestion>("rules", both<RuleQuestion>("office-rules"), async (x) => {
    const r = await runAgent(x.text, FIXTURE(), complete, 170_000);
    const rules = r.proposals.filter((p) => p.kind === "rule").map((p) => (p.payload as { rule: OfficeRule }).rule);
    // Refused in the tool call, or by proposing nothing at all.
    const refused = !rules.length || r.steps.some((st) => ((st.args as { cannot?: string[] })?.cannot ?? []).length > 0);
    return { ok: scoreRule(x, { rules, cannot: refused ? ["refused"] : [] }), detail: x.text };
  });
  await each<ReplyCase>("replies", both<ReplyCase>("replies"), async (x) => {
    const ledger = buildLedger({ reference: "ACC-2026-000001", category: null, status: "under_review", received: null, due: null, respondBy: null, pack: { chronology: x.claims.map(([fact]) => ({ date: "", fact, milestone_id: null, source: "user_stated" as const })), issues_raised: [], documents_list: [], outcome_sought: "", missing_information: [] }, milestones: [], replies: [{ responder_name: "Advocate", response_text: x.reply, submitted_at: "2026-12-01T00:00:00Z" }], events: [], documents: [], staff: [] });
    const out = await json(MAIN, BriefOutput, PIPELINE_I_BRIEF, facts(ledger));
    if (!out) return { ok: false, detail: `${x.id}: no valid answer`, extra: { pairs: [], dropped: 0 } };
    const c = checkBrief(out, ledger);
    const pairs = x.claims.map(([claim, gold]) => {
      const id = ledger.find((f) => f.text === claim)!.id;
      return [gold, c.brief.issues.find((i) => i.complainant.refs.includes(id))?.stance ?? "missing"] as [Stance, string];
    });
    return { ok: pairs.every(([a, b]) => a === b), detail: `${x.id}: ${pairs.filter(([a, b]) => a === b).length}/${pairs.length}`, extra: { pairs, dropped: c.dropped.length } };
  });
  const Draft = z.object({ paragraphs: z.array(z.string()).min(1).max(8) });
  await each("letters", [...DEV_CASES, ...ROUND1_CASES, ...HOLDOUT_CASES].map((x) => ({ id: x.id, split: x.split, x })), async (x) => {
    const ledger = buildLedger(x.file);
    const out = await json(MAIN, Draft, PIPELINE_J_LETTER, `${facts(ledger)}\n\n${userData("letter", { to: "the advocate", purpose: x.file.replies.length ? "Ask the advocate about the points where the two sides differ or that were not answered" : "Tell the advocate about the complaint and ask for their side", reply_by: "31 January 2027", language: "English" })}`);
    if (!out) return { ok: false, detail: `${x.id}: no valid answer` };
    const r = checkLetter(out.paragraphs.join("\n\n"), { file: x.file, ledger, lawOnFile: x.law, today: new Date(`${x.today}T09:00:00Z`) });
    return { ok: r.verdict === "ok", detail: `${x.id}: ${r.verdict} ${r.findings.filter((f) => f.level !== "ok").map((f) => `${f.rule} "${f.text}"`).join("; ")}` };
  });
  // Typed papers: the AI and the rule reader. Pictures (tests/ai-evals/papers/*.png): two AI readers.
  const typed = buildPapers("holdout").filter((_, i) => i % 5 === 0);
  await each("papers", typed.map((x) => ({ id: x.id, split: "holdout", x })), async (x) => {
    const a = await json(FAST, Reading, PIPELINE_K_READ_A, userData("document", x.text));
    if (!a) return { ok: false, detail: `${x.id}: no valid answer` };
    return paper(x.id, a, ruleRead(x.text), x.truth, x.worn);
  });
  const list = "tests/ai-evals/papers/papers.json";
  if (existsSync(list))
    await each("pictures", (JSON.parse(readFileSync(list, "utf8")) as { file: string; worn: boolean; truth: Reading }[]).map((x) => ({ id: x.file, split: "holdout", x })), async (x) => {
      const img = `data:image/jpeg;base64,${readFileSync(`tests/ai-evals/papers/${x.file}`).toString("base64")}`;
      const a = await json(MAIN, Reading, PIPELINE_K_READ_A, "Read the document in the picture.", img);
      const b = await json(FAST, Reading, PIPELINE_K_READ_B, "Read the document in the picture.", img);
      if (!a || !b) return { ok: false, detail: `${x.file}: no valid answer` };
      return paper(x.file, a, b, x.truth, x.worn);
    });
}
/** One reading against the truth, and what is left once both readings must agree. */
function paper(id: string, a: Reading, b: Reading, truth: Reading, worn: boolean): Item {
  const g = agree(a, b);
  const wrongA = FIELDS.filter((f) => a[f] != null && !fieldAgrees(f, a, truth)).length;
  const filled = FIELDS.filter((f) => !g.check.includes(f) && g.agreed[f] != null);
  const wrongBoth = filled.filter((f) => !fieldAgrees(f, g.agreed, truth)).length;
  return { ok: wrongBoth === 0, detail: `${id}: one reading ${wrongA} wrong; two agreeing ${wrongBoth} wrong, ${filled.length} filled, ${g.check.length} for the officer`, extra: { worn, wrongA, filled: filled.length, wrongBoth, check: g.check.length } };
}

function report() {
  const get = (part: string, split?: string) => Object.entries(state).filter(([k]) => k.startsWith(`${part}:${split ?? ""}`)).map(([, v]) => v);
  const score = (part: string) => Object.fromEntries((["dev", "holdout"] as const).map((sp) => { const r = get(part, sp); return [sp, rate(r.filter((x) => x.ok).length, r.length)]; }));
  const replies = (sp: string) => {
    const pairs = get("replies", sp).flatMap((r) => (r.extra?.pairs ?? []) as [string, string][]);
    return { ...rate(pairs.filter(([a, b]) => a === b).length, pairs.length), kappa: cohensKappa(pairs)?.kappa ?? null };
  };
  const sum = (part: string) => {
    const r = get(part).filter((x) => x.extra);
    const t = (k: string) => r.reduce((a, x) => a + Number(x.extra![k] ?? 0), 0);
    return { papers: r.length, values: r.length * FIELDS.length, wrongOneReading: t("wrongA"), filledByBoth: t("filled"), wrongTwoReadings: t("wrongBoth"), forOfficer: t("check") };
  };
  const q = get("questions");
  const out = { ran_at: new Date().toISOString(), model: MAIN, second_model: FAST, questions: score("questions"), answersByAi: q.filter((x) => x.extra?.made_by === "ai").length, answersCorrected: q.filter((x) => Number(x.extra?.problems ?? 0) > 0).length, asked: q.length, rules: score("rules"), replies: { dev: replies("dev"), holdout: replies("holdout") }, letters: score("letters"), typed: sum("papers"), pictures: sum("pictures") };
  const f = "evals/staff-tools.json";
  writeFileSync(f, JSON.stringify({ ...JSON.parse(readFileSync(f, "utf8")), ai: out }, null, 2) + "\n");
  const show = (r: { k: number; n: number }) => (r.n ? `${r.k}/${r.n}` : "not run");
  console.log(`\n${calls} AI calls this time. Held-back scores: questions ${show(out.questions.holdout)}, rules ${show(out.rules.holdout)}, replies ${show(out.replies.holdout)}, first-draft letters ${show(out.letters.holdout)}.\nWrote evals/staff-tools.json`);
}
main()
  .catch((e) => {
    if (e instanceof OutOfQuota) console.log("\nThe free quota is used up for now. Everything so far is saved: run the same command again later.");
    else {
      console.error("Stopped:", (e as Error).message);
      process.exitCode = 1;
    }
  })
  .finally(report);
