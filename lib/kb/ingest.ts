// Ingest one knowledge base document: upsert kb_documents, replace its chunks, embed each
// chunk in batches. Works with any Supabase client that can write the KB (service role
// in the script; service role after an admin check in the API route).
import type { SupabaseClient } from "@supabase/supabase-js";
import { chunkBySection, parseKbFile } from "./chunk";

export type Embedder = (texts: string[]) => Promise<number[][]>;

export async function ingestKbText(supabase: SupabaseClient, embed: Embedder, fileText: string, batchSize = 64) {
  const { meta, body } = parseKbFile(fileText);
  const chunks = chunkBySection(meta.title, body);
  if (chunks.length === 0) throw new Error(`${meta.title}: no content found.`);

  const { data: doc, error } = await supabase
    .from("kb_documents")
    .upsert(
      {
        title: meta.title,
        source_name: meta.source_name,
        source_url: meta.source_url ?? null,
        doc_type: meta.doc_type,
        effective_date: meta.effective_date ?? null,
        status: meta.status,
        licence_note: meta.licence_note ?? null,
      },
      { onConflict: "title" },
    )
    .select("id")
    .single();
  if (error || !doc) throw new Error(`${meta.title}: ${error?.message ?? "document upsert failed"}`);

  await supabase.from("kb_chunks").delete().eq("document_id", doc.id);

  const BATCH = batchSize;
  for (let i = 0; i < chunks.length; i += BATCH) {
    const batch = chunks.slice(i, i + BATCH);
    const vectors = await embed(batch.map((c) => `${c.section_label}\n${c.content}`));
    const { error: e2 } = await supabase.from("kb_chunks").insert(
      batch.map((c, j) => ({
        document_id: doc.id,
        section_label: c.section_label,
        content: c.content,
        embedding: JSON.stringify(vectors[j]),
        metadata_json: { document: meta.title, status: meta.status, effective_date: meta.effective_date ?? null, index: c.index },
      })),
    );
    if (e2) throw new Error(`${meta.title}: ${e2.message}`);
  }
  return { title: meta.title, chunks: chunks.length, status: meta.status };
}
