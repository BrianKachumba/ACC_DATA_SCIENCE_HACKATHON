// Load every kb/*.md file into the knowledge base (chunk + embed + store).
// Usage: npm run ingest            (all files)
//        npm run ingest -- kb/advocates-act.md
// Needs NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, OPENAI_API_KEY in .env.local.
import { config } from "dotenv";
import { readdirSync, readFileSync } from "fs";
import { join } from "path";
import OpenAI from "openai";
import { createClient } from "@supabase/supabase-js";
import { ingestKbText } from "../lib/kb/ingest";
import { aiSettings, fitEmbedding } from "../lib/ai/provider";

config({ path: ".env.local" });
config();

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const ai = aiSettings();
  if (!url || !key || !ai.apiKey) {
    throw new Error("Set NEXT_PUBLIC_SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY and AI_API_KEY (or OPENAI_API_KEY) in .env.local");
  }
  const supabase = createClient(url, key, { auth: { persistSession: false } });
  const openai = new OpenAI({ apiKey: ai.apiKey, baseURL: ai.baseURL });
  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
  // Free tiers limit requests per minute: retry with growing waits on 429 / 5xx.
  const embed = async (texts: string[]) => {
    for (let attempt = 1; ; attempt++) {
      try {
        const res = await openai.embeddings.create({ model: ai.embeddingModel, input: texts });
        await sleep(Number(process.env.INGEST_PAUSE_MS || 1500));
        return res.data.map((d) => fitEmbedding(d.embedding));
      } catch (e) {
        const status = (e as { status?: number }).status ?? 0;
        if (attempt >= 6 || !(status === 429 || status >= 500)) throw e;
        const wait = 15_000 * attempt;
        console.log(`  … provider busy or rate limited (${status}), waiting ${wait / 1000}s (attempt ${attempt}/6)`);
        await sleep(wait);
      }
    }
  };
  const batchSize = Number(process.env.INGEST_BATCH || 32);

  const args = process.argv.slice(2);
  const files = args.length ? args : readdirSync("kb").filter((f) => f.endsWith(".md") && !f.startsWith("_") && f.toLowerCase() !== "readme.md").map((f) => join("kb", f));
  if (files.length === 0) throw new Error("No kb/*.md files found. See kb/README.md.");

  let loaded = 0;
  for (const f of files) {
    const text = readFileSync(f, "utf8");
    if (!text.startsWith("---")) {
      console.log(`- skipped ${f} (no front matter, not a knowledge base document)`);
      continue;
    }
    const r = await ingestKbText(supabase, embed, text, batchSize);
    console.log(`✓ ${r.title}: ${r.chunks} chunks (${r.status})`);
    loaded++;
  }
  if (loaded === 0) throw new Error("No knowledge base documents were loaded. See kb/README.md for the format.");
}

main().catch((e) => {
  console.error("✗", e.message ?? e);
  process.exit(1);
});
