// One place that reads environment variables, with clear errors when one is missing.
// Model names live here (via env) so they can be swapped without code changes.
function required(name: string): string {
  const v = process.env[name];
  if (!v) throw new Error(`Missing environment variable ${name}. See .env.example.`);
  return v;
}

export const env = {
  supabaseUrl: () => process.env.NEXT_PUBLIC_SUPABASE_URL || required("SUPABASE_URL"),
  supabaseAnonKey: () => process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || required("SUPABASE_ANON_KEY"),
  supabaseServiceRoleKey: () => required("SUPABASE_SERVICE_ROLE_KEY"),
  openaiKey: () => process.env.AI_API_KEY || required("OPENAI_API_KEY"),
  modelMain: () => process.env.OPENAI_MODEL_MAIN || "gpt-4.1",
  modelFast: () => process.env.OPENAI_MODEL_FAST || "gpt-4.1-mini",
  embeddingModel: () => process.env.EMBEDDING_MODEL || "text-embedding-3-small",
  transcriptionModel: () => process.env.TRANSCRIPTION_MODEL || "whisper-1",
  /** Optional separate provider for speech-to-text (e.g. Groq, which has a free tier). */
  transcriptionBaseUrl: () => process.env.TRANSCRIPTION_BASE_URL || undefined,
  transcriptionApiKey: () => process.env.TRANSCRIPTION_API_KEY || undefined,
  aiRateLimitPerHour: () => Number(process.env.AI_RATE_LIMIT_PER_HOUR || 30),
  retrievalMinSimilarity: () => Number(process.env.RETRIEVAL_MIN_SIMILARITY || 0.3),
  siteUrl: () => process.env.NEXT_PUBLIC_SITE_URL || "http://localhost:3000",
};
