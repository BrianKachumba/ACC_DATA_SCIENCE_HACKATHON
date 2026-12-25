// Sentence embeddings for the triage test, made on this computer. No complaint text is sent to an
// AI provider: the model is downloaded once (about 120 MB, from Hugging Face) and runs locally.
//
//   npm install --no-save @huggingface/transformers   once (kept out of package.json so the
//                                                      Vercel build stays small)
//   npm run evals:embed                               writes evals/triage-embeddings.json
//   npm run evals:offline                             scores the embedding baseline on /evals
//
// The model is multilingual-e5-small (Wang et al., 2024): 384 numbers per text, trained on about
// 100 languages including Kiswahili. Sheng is in no model's training data, so its column on
// /evals is the honest test of how far that carries. EMBED_MODEL picks another model, for example
// Xenova/LaBSE; EMBED_PREFIX sets the text put before each complaint (e5 models expect "query: ").
// HF_MODELS_DIR reads a model from a local folder instead of downloading it.
//
// Each vector is stored with a hash of the text it came from, so a case whose text changes is
// left out of the baseline until this is run again. Commit the file: the report then rebuilds
// the baseline without the model.
import { readFileSync, writeFileSync } from "fs";
import { textHash, type TriageCase, type TriageEmbeddings } from "../lib/evals/triage";

const MODEL = process.env.EMBED_MODEL || "Xenova/multilingual-e5-small";
const PREFIX = process.env.EMBED_PREFIX ?? (/e5/i.test(MODEL) ? "query: " : "");
const OUT = "evals/triage-embeddings.json";

type Extractor = (texts: string[], o: { pooling: "mean"; normalize: boolean }) => Promise<{ tolist(): number[][] }>;
type Transformers = {
  pipeline: (task: "feature-extraction", model: string, o?: Record<string, unknown>) => Promise<Extractor>;
  env: { allowRemoteModels: boolean; localModelPath: string };
};

async function load(): Promise<Transformers> {
  // Imported by name at run time: the package is optional and not in package.json.
  const name = "@huggingface/transformers";
  try {
    return (await import(name)) as Transformers;
  } catch {
    console.error("✗ Install the model runtime first (it is not saved to package.json):\n  npm install --no-save @huggingface/transformers");
    process.exit(1);
  }
}

async function main() {
  const t = await load();
  if (process.env.HF_MODELS_DIR) {
    t.env.localModelPath = process.env.HF_MODELS_DIR;
    t.env.allowRemoteModels = false;
  }
  const cases = JSON.parse(readFileSync("tests/ai-evals/triage.json", "utf8")) as TriageCase[];
  console.log(`Embedding ${cases.length} triage cases with ${MODEL} on this computer (the first run downloads the model)…`);
  const extract = await t.pipeline("feature-extraction", MODEL, { dtype: "q8" });
  const vectors: TriageEmbeddings["vectors"] = {};
  const BATCH = 16;
  for (let i = 0; i < cases.length; i += BATCH) {
    const batch = cases.slice(i, i + BATCH);
    const out = (await extract(batch.map((c) => PREFIX + c.text), { pooling: "mean", normalize: true })).tolist();
    batch.forEach((c, j) => (vectors[c.id] = { h: textHash(c.text), v: out[j].map((x) => Math.round(x * 1e5) / 1e5) }));
    process.stdout.write(`  ${Math.min(i + BATCH, cases.length)}/${cases.length}\r`);
  }
  const dims = Object.values(vectors)[0]?.v.length ?? 0;
  const file: TriageEmbeddings & { dims: number; prefix: string; created_at: string } = { model: MODEL, dims, prefix: PREFIX, created_at: new Date().toISOString(), vectors };
  writeFileSync(OUT, JSON.stringify(file) + "\n");
  console.log(`\nWrote ${OUT} (${cases.length} cases, ${dims} numbers each). Run npm run evals:offline to score the baseline, then commit both files.`);
}

main().catch((e) => {
  const msg = String(e?.message ?? e);
  console.error("✗", msg);
  if (/fetch failed|ENOTFOUND|ECONNREFUSED|403|getaddrinfo/i.test(msg))
    console.error("  The model could not be downloaded from huggingface.co. Check the connection, or download the model folder and set HF_MODELS_DIR to it.");
  process.exit(1);
});
