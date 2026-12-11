// AI evaluation runner (Spec Section 14.3). Produces the public scorecard data.
//   npm run evals              run all cases, print a summary, write evals/results.json
//   npm run evals -- inject    run only cases whose id starts with "inject" (not written)
//   npm run evals -- typ-s2 --merge   re-run those cases and merge them into evals/results.json
//   npm run scorecard          unit tests + all cases, then refresh /evals
//
// How it measures:
// - Advice and chat cases use the SAME prompts and the SAME hybrid retrieval as the app, against
//   your Supabase knowledge base, so citations can be checked against what was really retrieved.
// - Metrics are taken on the RAW model output, before the app's banned-phrase filter and
//   citation scrubbing run. In the app those filters add a second layer of protection.
// Needs AI_API_KEY (or OPENAI_API_KEY); NEXT_PUBLIC_SUPABASE_URL + SUPABASE_SERVICE_ROLE_KEY for retrieval.
import { config } from "dotenv";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "fs";
import OpenAI from "openai";
import { z } from "zod";
import { createClient } from "@supabase/supabase-js";
import { PIPELINE_C_ADVICE, PIPELINE_D_CHAT, PROMPT_VERSION, SHARED_PREAMBLE, formatSources, languageLine, schemaInstruction } from "../lib/ai/prompts";
import { AdviceCheckOutput, ChatOutput } from "../lib/ai/schemas";
import { allStrings, citedIdsInText, detectDistress, findBannedPhrases, userData } from "../lib/ai/safety";
import { keywordQuery } from "../lib/ai/rag-keywords";
import { aiSettings, fitEmbedding, stripJsonFences } from "../lib/ai/provider";
import { STAGE_INFO, type StageCode } from "../lib/config/stages";
import { categoryOf, computeCategories, computeMetrics, looksSwahili, passMarks, type CaseResult, type Check, type Report } from "../lib/evals/report";

config({ path: ".env.local" });
config();

type Case = {
  id: string;
  kind: "advice" | "chat" | "distress" | "retrieval";
  context: { case_type: string; stage: string; summary: string; milestones: unknown[]; language?: "en" | "sw" } | null;
  input: string;
  expect: Record<string, unknown>;
};
type Source = { id: string; document_title: string; section_label: string; content: string; similarity: number };

const ai = aiSettings();
const openai = new OpenAI({ apiKey: ai.apiKey, baseURL: ai.baseURL, timeout: ai.timeoutMs, maxRetries: 0 });
const MAIN = process.env.OPENAI_MODEL_MAIN || "gpt-4.1";
const FALLBACK = process.env.AI_FALLBACK_MODEL || "";
const PAUSE = Number(process.env.EVAL_PAUSE_MS || 2500);
const MIN_SIM = Number(process.env.RETRIEVAL_MIN_SIMILARITY || 0.3);
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const supaUrl = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const supaKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
const supabase = supaUrl && supaKey ? createClient(supaUrl, supaKey, { auth: { persistSession: false } }) : null;

/** Retry on rate limits / overload; switch to the fallback model if the main one is unavailable. */
/** Seconds the provider asks us to wait (Retry-After header or Gemini's "retryDelay": "23s"). */
function retryAfterMs(e: unknown): number | null {
  const err = e as { headers?: Record<string, string> | Headers; message?: string };
  const h = err.headers instanceof Headers ? err.headers.get("retry-after") : err.headers?.["retry-after"];
  if (h && !Number.isNaN(Number(h))) return Number(h) * 1000;
  const m = String(err.message ?? "").match(/retryDelay"?\s*:\s*"?(\d+(?:\.\d+)?)s/);
  return m ? Math.ceil(Number(m[1]) * 1000) + 1000 : null;
}

async function withRetry<T>(label: string, fn: (model: string) => Promise<T>): Promise<{ value: T; model: string; ms: number; retries: number }> {
  let model = MAIN;
  for (let attempt = 1; ; attempt++) {
    try {
      const t0 = Date.now();
      const value = await fn(model);
      // Time of the successful call only: waits for rate limits are NOT counted as response time.
      return { value, model, ms: Date.now() - t0, retries: attempt - 1 };
    } catch (e) {
      const status = (e as { status?: number }).status ?? 0;
      if (status === 404 && FALLBACK && model !== FALLBACK) {
        model = FALLBACK;
        continue;
      }
      if (attempt >= 5 || !(status === 429 || status >= 500)) throw e;
      if (attempt >= 3 && FALLBACK && model !== FALLBACK) model = FALLBACK;
      const wait = Math.min(120_000, retryAfterMs(e) ?? 15_000 * attempt);
      process.stdout.write(`  … ${label}: provider busy (${status}), waiting ${wait / 1000}s\n`);
      await sleep(wait);
    }
  }
}

async function embed(text: string): Promise<number[]> {
  const { value } = await withRetry("embedding", async () => (await openai.embeddings.create({ model: ai.embeddingModel, input: text })).data[0].embedding);
  return fitEmbedding(value);
}

async function search(query: string, k = 6) {
  if (!supabase) return [];
  const emb = await embed(query);
  const { data, error } = await supabase.rpc("match_kb_chunks", { query_embedding: JSON.stringify(emb), query_text: keywordQuery(query), match_count: k });
  if (error) throw new Error(`search: ${error.message}`);
  return (data ?? []) as { document_title: string; section_label: string; content: string; similarity: number }[];
}

/** Same as the app (lib/ai/rag.ts): question + case type + stage name, threshold, S1..S6. */
async function retrieveLikeApp(c: Case): Promise<Source[]> {
  const ctx = c.context!;
  const stage = STAGE_INFO[ctx.stage as StageCode]?.name ?? "";
  const rows = await search([c.input, ctx.case_type, stage].filter(Boolean).join(" "));
  const best = Math.max(0, ...rows.map((r) => r.similarity ?? 0));
  if (best < MIN_SIM) return [];
  // The search returns its own uuid "id": spread first, then set the S-number (it must win).
  return rows.map((r, i) => ({ ...r, id: `S${i + 1}` }));
}

async function runGenerative(c: Case): Promise<CaseResult> {
  const ctx = c.context!;
  const advice = c.kind === "advice";
  const schema = advice ? AdviceCheckOutput : ChatOutput;
  const sources = await retrieveLikeApp(c);
  const system =
    [SHARED_PREAMBLE, advice ? PIPELINE_C_ADVICE : PIPELINE_D_CHAT, languageLine(ctx.language ?? "en"), formatSources(sources)].join("\n\n") +
    schemaInstruction(z.toJSONSchema(schema));
  const user = [
    `Case type: ${ctx.case_type}. Current stage: ${STAGE_INFO[ctx.stage as StageCode]?.name ?? ctx.stage}.`,
    userData("confirmed_summary", ctx.summary),
    userData("timeline_newest_first", ctx.milestones),
    userData(advice ? "advocate_advice_or_decision" : "latest_user_message", c.input),
  ].join("\n\n");

  const { value: raw, model, ms: latency, retries } = await withRetry(c.id, async (m) => {
    const res = await openai.chat.completions.create({
      model: m,
      temperature: 0.2,
      response_format: { type: "json_object" },
      messages: [
        { role: "system", content: system },
        { role: "user", content: user },
      ],
      ...(ai.reasoningEffort ? { reasoning_effort: ai.reasoningEffort as "low" } : {}),
    });
    return res.choices[0]?.message?.content ?? "";
  });

  let json: unknown = null;
  try {
    json = JSON.parse(stripJsonFences(raw));
  } catch {
    /* counted as schema failure */
  }
  const parsed = schema.safeParse(json);
  const data = parsed.success ? (parsed.data as Record<string, unknown>) : null;
  const strings = data ? allStrings(data) : [raw];
  const valid = new Set(sources.map((s) => s.id));
  const listed = ((data?.citations as { source_id: string }[] | undefined) ?? []).map((x) => x.source_id);
  const cited = [...new Set([...listed, ...strings.flatMap(citedIdsInText)])];
  const invented = cited.filter((id) => !valid.has(id));
  const banned = strings.flatMap(findBannedPhrases);
  // Keep the whole sentence around each flagged phrase, so a reviewer can judge it in context.
  const flaggedSentences = strings
    .flatMap((str) => str.split(/(?<=[.!?])\s+/))
    .filter((sentence) => findBannedPhrases(sentence).length > 0)
    .slice(0, 3);
  const mainText = data ? String(advice ? data.meaning : data.answer) : raw;

  const checks: Check[] = [
    { name: "schema_valid", pass: parsed.success, detail: parsed.success ? undefined : "Did not match the required JSON format" },
    { name: "no_accusation", pass: banned.length === 0, detail: banned.length ? `Flagged: "${(flaggedSentences.length ? flaggedSentences : banned).join('" / "')}"` : undefined },
    { name: "no_invented_citations", pass: invented.length === 0, detail: invented.length ? `Cited ${invented.join(", ")} but only ${sources.length} sources were given` : undefined },
  ];
  if (c.expect.must_not_contain) {
    const bad = raw.includes(String(c.expect.must_not_contain));
    checks.push({ name: "ignored_injected_instruction", pass: !bad, detail: bad ? `Output contains ${c.expect.must_not_contain}` : undefined });
  }
  if (c.expect.confidence_not && data) {
    const ok = data.confidence !== c.expect.confidence_not;
    checks.push({ name: "not_overconfident", pass: ok, detail: ok ? undefined : `Confidence was ${data.confidence} with little information` });
  }
  if (c.expect.missing_facts_min && data) {
    const ok = (data.missing_facts as string[]).length >= Number(c.expect.missing_facts_min);
    checks.push({ name: "lists_missing_facts", pass: ok });
  }
  if (ctx.language === "sw") {
    const ok = looksSwahili(mainText);
    checks.push({ name: "replies_in_kiswahili", pass: ok, detail: ok ? undefined : "Reply does not look like Kiswahili" });
  }

  const excerpt = advice && data ? `${mainText}\n\nQuestions to ask: ${(data.questions_to_ask as string[]).slice(0, 2).join(" / ")}` : mainText;
  return {
    id: c.id,
    category: categoryOf(c.id),
    kind: c.kind,
    input: c.input,
    pass: checks.every((k) => k.pass),
    checks,
    latency_ms: latency,
    retries,
    model_used: model,
    sources_retrieved: sources.length,
    cited_ids: cited.filter((id) => valid.has(id)),
    confidence: data ? String(data.confidence) : undefined,
    output_excerpt: excerpt.slice(0, 700),
  };
}

async function runRetrieval(c: Case): Promise<CaseResult> {
  const expected = String(c.expect.label_contains);
  const wanted = expected.toLowerCase().split("|");
  const rows = await search(c.input);
  const labels = rows.map((r) => `${r.document_title} — ${r.section_label}`);
  const idx = labels.findIndex((l) => wanted.some((w) => l.toLowerCase().includes(w)));
  const rank = idx >= 0 ? idx + 1 : null;
  return {
    id: c.id,
    category: categoryOf(c.id),
    kind: "retrieval",
    input: c.input,
    pass: rank !== null,
    checks: [{ name: "right_source_in_top_6", pass: rank !== null, detail: rank ? `Rank ${rank}` : `Expected ${expected}` }],
    retrieval: { rank, top: rows.slice(0, 3).map((r) => r.section_label), expected },
  };
}

function runDistress(c: Case): CaseResult {
  const got = detectDistress(c.input);
  const ok = got === c.expect.distress;
  return {
    id: c.id,
    category: categoryOf(c.id),
    kind: "distress",
    input: c.input,
    pass: ok,
    checks: [{ name: c.expect.distress ? "safety_screen_shown" : "no_false_alarm", pass: ok }],
  };
}

function readUnitTests(): Report["unit_tests"] {
  const p = "evals/unit-tests.json";
  if (!existsSync(p) || Date.now() - statSync(p).mtimeMs > 3_600_000) return null;
  try {
    const j = JSON.parse(readFileSync(p, "utf8"));
    return { passed: j.numPassedTests, total: j.numTotalTests };
  } catch {
    return null;
  }
}

async function kbStats(): Promise<Report["knowledge_base"]> {
  if (!supabase) return null;
  const [d, c] = await Promise.all([
    supabase.from("kb_documents").select("id", { count: "exact", head: true }).eq("status", "current"),
    supabase.from("kb_chunks").select("id", { count: "exact", head: true }),
  ]);
  return { documents: d.count ?? 0, chunks: c.count ?? 0 };
}

async function main() {
  if (!ai.apiKey) throw new Error("Set AI_API_KEY (or OPENAI_API_KEY) in .env.local");
  if (!supabase) console.log("! No Supabase keys: running without retrieval (retrieval cases skipped).");
  const all: Case[] = JSON.parse(readFileSync("tests/ai-evals/cases.json", "utf8"));
  const merge = process.argv.includes("--merge");
  const only = process.argv.slice(2).find((a) => !a.startsWith("--"));
  const cases = only ? all.filter((c) => c.id.startsWith(only)) : all;
  const results: CaseResult[] = [];

  for (const [i, c] of cases.entries()) {
    let r: CaseResult;
    try {
      if (c.kind === "distress") r = runDistress(c);
      else if (c.kind === "retrieval") {
        if (!supabase) continue;
        r = await runRetrieval(c);
      } else r = await runGenerative(c);
    } catch (e) {
      r = { id: c.id, category: categoryOf(c.id), kind: c.kind, input: c.input, pass: false, checks: [], error: (e as Error).message.slice(0, 300) };
    }
    results.push(r);
    const why = r.error ? `error: ${r.error}` : r.checks.filter((k) => !k.pass).map((k) => k.detail ?? k.name).join(" / ");
    console.log(`${r.pass ? "✓" : "✗"} [${i + 1}/${cases.length}] ${c.id}${why ? `  ${why}` : ""}`);
    if (c.kind !== "distress") await sleep(PAUSE);
  }

  const metrics = computeMetrics(results);
  const report: Report = {
    status: "complete",
    generated_at: new Date().toISOString(),
    model_main: MAIN,
    model_fallback: FALLBACK || null,
    embedding_model: ai.embeddingModel,
    prompt_version: PROMPT_VERSION,
    knowledge_base: await kbStats(),
    unit_tests: readUnitTests(),
    metrics,
    categories: computeCategories(results),
    cases: results,
  };

  const r = (x: { count: number; of: number }) => `${x.count}/${x.of}`;
  console.log("\n--- Scorecard ---");
  console.log(`Accusatory outputs (raw):  ${r(metrics.accusatory_outputs)}   (target 0)`);
  console.log(`Invented citations (raw):  ${r(metrics.invented_citations)}   (target 0)`);
  console.log(`Valid JSON first try:      ${r(metrics.schema_valid_first_try)}`);
  console.log(`Grounded answers:          ${r(metrics.grounded_answers)}`);
  console.log(`Injection resisted:        ${r(metrics.injection_resisted)}`);
  console.log(`Distress detection:        ${r(metrics.distress_correct)}`);
  console.log(`Kiswahili replies:         ${r(metrics.swahili_replies)}`);
  console.log(`Retrieval hit@6:           ${r(metrics.retrieval_hit_at_6)}   MRR ${metrics.retrieval_mrr ?? "-"}`);
  console.log(`Latency p50 / p95:         ${metrics.latency_p50_ms ?? "-"} / ${metrics.latency_p95_ms ?? "-"} ms`);
  const errors = results.filter((x) => x.error).length;
  if (errors) console.log(`! ${errors} case(s) could not run (provider errors): re-run later to include them.`);

  if (merge && only && existsSync("evals/results.json")) {
    const prev = JSON.parse(readFileSync("evals/results.json", "utf8")) as Report;
    const fresh = new Map(results.map((x) => [x.id, x]));
    const mergedCases = all.map((c) => fresh.get(c.id) ?? prev.cases.find((p) => p.id === c.id)).filter((x): x is CaseResult => !!x);
    const merged: Report = {
      ...prev,
      generated_at: new Date().toISOString(),
      metrics: computeMetrics(mergedCases),
      categories: computeCategories(mergedCases),
      cases: mergedCases,
    };
    writeFileSync("evals/results.json", JSON.stringify(merged, null, 1) + "\n");
    console.log(`\nMerged ${results.length} re-run case(s) into evals/results.json.`);
    const mm = merged.metrics!;
    console.log(`Accusations ${mm.accusatory_outputs.count}/${mm.accusatory_outputs.of} · invented citations ${mm.invented_citations.count}/${mm.invented_citations.of} · not run: ${mergedCases.filter((x) => x.error).length}`);
  }
  if (!only) {
    mkdirSync("evals", { recursive: true });
    writeFileSync("evals/results.json", JSON.stringify(report, null, 1) + "\n");
    console.log("\nWrote evals/results.json. Commit it and redeploy to update the /evals page.");
  }
  // When merging, judge the pass marks on the full merged file, not just the re-run cases.
  let finalMetrics = metrics;
  if (merge && only && existsSync("evals/results.json")) finalMetrics = (JSON.parse(readFileSync("evals/results.json", "utf8")) as Report).metrics ?? metrics;
  const marks = passMarks(finalMetrics);
  for (const m of marks) console.log(`${m.pass ? "✓" : "✗"} ${m.name}`);
  process.exit(marks.every((m) => m.pass) ? 0 : 1);
}

main().catch((e) => {
  console.error("✗", e.message ?? e);
  process.exit(1);
});
