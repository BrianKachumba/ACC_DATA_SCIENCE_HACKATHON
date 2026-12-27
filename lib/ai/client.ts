// The one place that talks to OpenAI (server only). Implements Spec Section 10.1:
// 30s timeout, retry once, low temperature, JSON output validated with Zod (retry once
// with the error), banned-phrase scan with one neutral regeneration, rate limit, ai_logs.
import "server-only";
import OpenAI from "openai";
import { createHash } from "crypto";
import { z } from "zod";
import { env } from "@/lib/env";
import { createAdminClient } from "@/lib/db/admin";
import { PROMPT_VERSION, REGENERATE_NEUTRAL, schemaInstruction } from "./prompts";
import { allStrings, findBannedPhrases, lastResortGuard, redact } from "./safety";
import { aiBudget, aiSettings, fitEmbedding, isFallbackError, stripJsonFences } from "./provider";
import { ApiError } from "@/lib/api";

let client: OpenAI | null = null;
/** Chat + embeddings client. Works with OpenAI or any OpenAI-compatible API (AI_BASE_URL). */
export function openai() {
  if (!client) {
    const s = aiSettings();
    client = new OpenAI({ apiKey: env.openaiKey(), baseURL: s.baseURL, timeout: s.timeoutMs, maxRetries: 1 });
  }
  return client;
}

let sttClient: OpenAI | null = null;
/** Speech-to-text client: a separate provider if TRANSCRIPTION_BASE_URL is set, else the main one. */
export function transcriptionClient() {
  const base = env.transcriptionBaseUrl();
  if (!base) return openai();
  if (!sttClient) sttClient = new OpenAI({ apiKey: env.transcriptionApiKey() ?? env.openaiKey(), baseURL: base, timeout: 60_000, maxRetries: 1 });
  return sttClient;
}

export class AiFailure extends Error {}

export async function enforceRateLimit(userId: string) {
  const since = new Date(Date.now() - 3600_000).toISOString();
  const { count } = await createAdminClient()
    .from("ai_logs")
    .select("id", { count: "exact", head: true })
    .eq("user_id", userId)
    .gte("created_at", since);
  if ((count ?? 0) >= env.aiRateLimitPerHour()) {
    throw new ApiError(429, "You have reached the hourly limit for AI requests. Please try again later.");
  }
}

type CallOptions<T extends z.ZodTypeAny> = {
  feature: string;
  userId: string | null;
  schema: T;
  system: string;
  user: string;
  model?: "main" | "fast";
  /** Scan output for accusatory / directive phrases (default true). */
  safetyScan?: boolean;
  /** Sampling temperature (default 0.2). Triage voting uses a higher one so the runs are independent. */
  temperature?: number;
  /** Keeps repeated runs of the same request apart in the response cache and ai_logs, e.g. "vote2". */
  cacheTag?: string;
  /** Pictures for the model to read, as data URLs (the evidence desk). They cannot be redacted. */
  images?: string[];
};

export type CallResult<T> = { data: T; model: string; flagged: boolean };

export async function callJSON<T extends z.ZodTypeAny>(opts: CallOptions<T>): Promise<CallResult<z.infer<T>>> {
  let model = opts.model === "fast" ? env.modelFast() : env.modelMain();
  const fallback = process.env.AI_FALLBACK_MODEL || "";
  let usedFallback = false;
  const system = opts.system + schemaInstruction(z.toJSONSchema(opts.schema));
  const userText = redact(opts.user);
  // What the response cache matches on: the request, plus the run number for repeated runs.
  const pictures = (opts.images ?? []).map((i) => createHash("sha256").update(i).digest("hex")).join(",");
  const hashText = [userText, opts.cacheTag && `#${opts.cacheTag}`, pictures && `#images:${pictures}`].filter(Boolean).join("\n");
  const started = Date.now();
  const budget = aiBudget();

  // Rehearsed demos: an identical request (same feature, prompts, input and user) made recently
  // gets the same validated answer again, instantly and without using the free-tier quota.
  const hit = await cachedAnswer(opts.feature, opts.userId, hashText, budget.responseCacheHours, opts.schema);
  if (hit) return { data: hit.data, model: `${hit.model} (cached)`, flagged: false };
  const messages: OpenAI.Chat.ChatCompletionMessageParam[] = [
    { role: "system", content: system },
    { role: "user", content: opts.images?.length ? [{ type: "text", text: userText }, ...opts.images.map((url) => ({ type: "image_url" as const, image_url: { url } }))] : userText },
  ];

  let flagged = false;
  let lastError = "";
  let result: z.infer<T> | null = null;

  // Up to 3 attempts: first try, one retry on schema failure, one neutral regeneration.
  for (let attempt = 0; attempt < 3 && result === null; attempt++) {
    let raw: string;
    // Stay inside the time budget: the main model's first try is capped so the backup still has time.
    const left = budget.totalBudgetMs - (Date.now() - started);
    if (left < 3_000) {
      lastError = lastError || "The AI took too long to answer.";
      break;
    }
    const timeout = !usedFallback && attempt === 0 && fallback ? Math.min(budget.primaryTimeoutMs, left) : left;
    try {
      const res = await openai().chat.completions.create(
        {
          model,
          temperature: opts.temperature ?? 0.2,
          response_format: { type: "json_object" },
          messages,
          ...(aiSettings().reasoningEffort ? { reasoning_effort: aiSettings().reasoningEffort as "low" } : {}),
        },
        { timeout, maxRetries: 0 },
      );
      raw = res.choices[0]?.message?.content ?? "";
    } catch (e) {
      lastError = e instanceof Error ? e.message : String(e);
      // Slow, overloaded, rate limited or unavailable: move to the backup model once.
      if (fallback && !usedFallback && fallback !== model && isFallbackError(e)) {
        usedFallback = true;
        model = fallback;
        attempt--; // this attempt did not produce an answer, so do not count it
        continue;
      }
      break;
    }

    let parsedJson: unknown;
    try {
      parsedJson = JSON.parse(stripJsonFences(raw));
    } catch {
      lastError = "Reply was not valid JSON.";
      messages.push({ role: "assistant", content: raw }, { role: "user", content: `${lastError} Return only JSON.` });
      continue;
    }
    const parsed = opts.schema.safeParse(parsedJson);
    if (!parsed.success) {
      lastError = JSON.stringify(parsed.error.issues).slice(0, 1500);
      messages.push(
        { role: "assistant", content: raw },
        { role: "user", content: `The JSON did not match the schema. Errors: ${lastError}. Fix them and return the full JSON.` },
      );
      continue;
    }

    if (opts.safetyScan !== false) {
      const hits = allStrings(parsed.data).flatMap(findBannedPhrases);
      if (hits.length > 0) {
        flagged = true;
        if (attempt < 2) {
          messages.push({ role: "assistant", content: raw }, { role: "user", content: REGENERATE_NEUTRAL });
          continue;
        }
        // Last resort: strip offending sentences.
        result = lastResortGuard(parsed.data);
        break;
      }
    }
    result = parsed.data;
  }

  await logAi({
    userId: opts.userId,
    feature: opts.feature,
    model,
    input: hashText,
    output: result ?? { error: lastError },
    latency: Date.now() - started,
    flagged,
  });

  if (result === null) throw new AiFailure(lastError || "AI did not return a valid answer.");
  return { data: result, model, flagged };
}

/** A validated earlier answer to exactly the same request, if the response cache is switched on. */
async function cachedAnswer<T extends z.ZodTypeAny>(feature: string, userId: string | null, input: string, hours: number, schema: T) {
  if (!hours) return null;
  try {
    let q = createAdminClient()
      .from("ai_logs")
      .select("model, output_json")
      .eq("feature", feature)
      .eq("prompt_version", PROMPT_VERSION)
      .eq("input_hash", createHash("sha256").update(input).digest("hex"))
      .gte("created_at", new Date(Date.now() - hours * 3600_000).toISOString())
      .order("created_at", { ascending: false })
      .limit(1);
    q = userId ? q.eq("user_id", userId) : q.is("user_id", null);
    const { data } = await q.maybeSingle();
    const row = data as { model: string; output_json: unknown } | null;
    if (!row) return null;
    const parsed = schema.safeParse(row.output_json);
    return parsed.success ? { data: parsed.data as z.infer<T>, model: row.model } : null;
  } catch {
    return null;
  }
}

export async function logAi(p: {
  userId: string | null;
  feature: string;
  model: string;
  input: string;
  output: unknown;
  latency: number;
  flagged: boolean;
}) {
  try {
    await createAdminClient()
      .from("ai_logs")
      .insert({
        user_id: p.userId,
        feature: p.feature,
        model: p.model,
        prompt_version: PROMPT_VERSION,
        input_hash: createHash("sha256").update(p.input).digest("hex"),
        // Output is redacted again before storage; the raw input is never stored, only its hash.
        output_json: JSON.parse(redact(JSON.stringify(p.output ?? null))),
        latency_ms: p.latency,
        flagged: p.flagged,
      } as never);
  } catch (e) {
    console.error("ai_logs insert failed", e);
  }
}

export async function embed(texts: string[]): Promise<number[][]> {
  const res = await openai().embeddings.create({ model: env.embeddingModel(), input: texts });
  return res.data.map((d) => fitEmbedding(d.embedding));
}
