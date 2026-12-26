// Retrieval (Spec Section 10.2): build a query from question + case type + stage, run
// hybrid search (vector + full text, fused with RRF, current documents only), keep the
// best 6, apply a similarity threshold, number them S1..S6, and validate citations after.
import "server-only";
export { finaliseCitations } from "./citations";
import { createAdminClient } from "@/lib/db/admin";
import { env } from "@/lib/env";
import { STAGE_INFO, type StageCode } from "@/lib/config/stages";
import { embed } from "./client";
import { keywordQuery } from "./rag-keywords";

export type RetrievedSource = {
  id: string; // S1..S6 in the prompt
  chunk_id: string;
  document_title: string;
  section_label: string;
  source_url: string | null;
  content: string;
  similarity: number;
};

export async function retrieve(params: {
  question: string;
  caseType?: string | null;
  stage?: StageCode | null;
  extraTerms?: string;
  k?: number;
}): Promise<RetrievedSource[]> {
  const stageName = params.stage ? STAGE_INFO[params.stage].name : "";
  const query = [params.question, params.caseType, stageName, params.extraTerms].filter(Boolean).join(" ").slice(0, 2000);

  let embedding: number[];
  try {
    [embedding] = await embed([query]);
  } catch (e) {
    console.error("embedding failed", e);
    return [];
  }

  // Full-text uses fewer, meaningful words (websearch syntax treats them as AND).
  const ftsQuery = keywordQuery(query);

  const { data, error } = await createAdminClient().rpc("match_kb_chunks", {
    query_embedding: JSON.stringify(embedding),
    query_text: ftsQuery,
    match_count: params.k ?? 6,
  } as never);
  if (error || !data) {
    console.error("retrieval failed", error);
    return [];
  }

  const rows = data as {
    id: string;
    document_title: string;
    section_label: string;
    source_url: string | null;
    content: string;
    similarity: number;
  }[];

  // Threshold: if even the best match is weak, pass no sources so the model says "no source found".
  const best = Math.max(0, ...rows.map((r) => r.similarity ?? 0));
  if (best < env.retrievalMinSimilarity()) return [];

  return rows.map((r, i) => ({
    id: `S${i + 1}`,
    chunk_id: r.id,
    document_title: r.document_title,
    section_label: r.section_label,
    source_url: r.source_url,
    content: r.content,
    similarity: r.similarity,
  }));
}

