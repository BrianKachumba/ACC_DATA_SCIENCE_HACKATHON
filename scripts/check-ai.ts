// Quick self-test of the AI setup in .env.local:  npm run ai:check
// 1) lists models your key can use, 2) makes one JSON chat call with the main model,
// 3) makes one embedding and checks it fits the database (1536 numbers),
// 4) checks Supabase search is reachable (if Supabase keys are set).
import { config } from "dotenv";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { aiSettings, fitEmbedding, stripJsonFences } from "../lib/ai/provider";

config({ path: ".env.local" });
config();

const ok = (m: string) => console.log(`✓ ${m}`);
const bad = (m: string) => console.log(`✗ ${m}`);

async function main() {
  const s = aiSettings();
  if (!s.apiKey) return bad("No AI_API_KEY (or OPENAI_API_KEY) in .env.local");
  console.log(`Provider: ${s.baseURL ?? "OpenAI (default)"}`);
  const ai = new OpenAI({ apiKey: s.apiKey, baseURL: s.baseURL, timeout: s.timeoutMs, maxRetries: 0 });
  const main = process.env.OPENAI_MODEL_MAIN || "gpt-4.1";
  let failed = false;

  try {
    const names: string[] = [];
    for await (const m of ai.models.list()) names.push(m.id.replace(/^models\//, ""));
    const useful = names.filter((n) => /flash|pro|embedding|gpt|text-embedding/i.test(n)).sort();
    ok(`Key works. Models you can use (${useful.length}):\n   ${useful.join("\n   ")}`);
    if (!names.includes(main)) {
      bad(`OPENAI_MODEL_MAIN="${main}" is not in that list. Pick one of the names above.`);
      failed = true;
    }
  } catch (e) {
    bad(`Could not list models: ${(e as Error).message}`);
    failed = true;
  }

  const chatModels = [...new Set([main, process.env.OPENAI_MODEL_FAST, process.env.AI_FALLBACK_MODEL].filter(Boolean) as string[])];
  let anyChatWorks = false;
  for (const m of chatModels) {
    try {
      const t = Date.now();
      const res = await ai.chat.completions.create({
        model: m,
        temperature: 0.2,
        response_format: { type: "json_object" },
        messages: [
          { role: "system", content: 'Reply only with JSON: {"ok": true, "word": "<one Swahili word for justice>"}' },
          { role: "user", content: "Test" },
        ],
        ...(s.reasoningEffort ? { reasoning_effort: s.reasoningEffort as "low" } : {}),
      });
      const parsed = JSON.parse(stripJsonFences(res.choices[0]?.message?.content ?? ""));
      ok(`Chat (${m}) returned JSON in ${Date.now() - t} ms: ${JSON.stringify(parsed)}`);
      anyChatWorks = true;
    } catch (e) {
      const status = (e as { status?: number }).status;
      const hint = status === 404 ? " (model not available to your key: pick another from the list above)" : status === 503 ? " (Google is busy: try again in a minute)" : "";
      bad(`Chat (${m}) failed${hint}: ${(e as Error).message.slice(0, 200)}`);
      if (m === main) failed = true;
    }
  }
  if (!anyChatWorks) failed = true;

  try {
    const res = await ai.embeddings.create({ model: s.embeddingModel, input: ["Advocates Complaints Commission"] });
    const raw = res.data[0].embedding;
    const fitted = fitEmbedding(raw);
    ok(`Embedding (${s.embeddingModel}) returned ${raw.length} numbers, stored as ${fitted.length}`);
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
    if (url && key) {
      const sb = createClient(url, key, { auth: { persistSession: false } });
      const { data, error } = await sb.rpc("match_kb_chunks", { query_embedding: JSON.stringify(fitted), query_text: "complaint", match_count: 3 });
      if (error) {
        bad(`Supabase search failed: ${error.message}. Re-run supabase/migrations/0003_search.sql in the SQL Editor.`);
        failed = true;
      } else {
        ok(`Supabase search works (${(data ?? []).length} knowledge base matches${(data ?? []).length ? "" : ": run npm run ingest"})`);
      }
    }
  } catch (e) {
    bad(`Embedding failed: ${(e as Error).message}`);
    failed = true;
  }

  console.log(failed ? "\nSomething needs fixing (see ✗ above)." : "\nAll good. Run: npm run ingest, then npm run dev");
  process.exit(failed ? 1 : 0);
}

main();
