// Server helpers for officer intake: duplicate check (one embedding call + one SQL function).
import "server-only";
import { embed } from "@/lib/ai/client";
import { complaintEmbeddingText } from "@/lib/similar-text";
import { ACC_CONFIG } from "@/lib/config/acc";
import type { ComplaintPack } from "@/lib/ai/schemas";
import type { createClient } from "@/lib/db/server";

export type DuplicateCandidate = {
  id: string;
  reference_number: string;
  category: string | null;
  status: string;
  intake_channel: string;
  received_at: string | null;
  similarity: number | null;
  same_advocate: boolean;
  same_contact: boolean;
  /** Strong enough to warn the officer before registering. */
  likely: boolean;
};

export async function findDuplicates(
  supabase: Awaited<ReturnType<typeof createClient>>,
  pack: Partial<ComplaintPack>,
  contact: { phone?: string | null; email?: string | null },
): Promise<DuplicateCandidate[]> {
  const text = complaintEmbeddingText(pack);
  let embedding: number[] | null = null;
  if (text.length > 20) {
    try {
      [embedding] = await embed([text]);
    } catch (e) {
      console.error("duplicate check embedding failed", e); // still check LSK and contact matches
    }
  }
  const { data, error } = await supabase.rpc("intake_duplicate_candidates", {
    p_embedding: embedding ? JSON.stringify(embedding) : null,
    p_lsk: pack.advocate_details?.lsk_number ?? null,
    p_phone: contact.phone ?? null,
    p_email: contact.email ?? null,
    p_limit: 5,
  } as never);
  if (error) {
    console.error("duplicate check failed", error);
    return [];
  }
  const min = Number(process.env.INTAKE_DUPLICATE_SIMILARITY || ACC_CONFIG.intakeDuplicateSimilarity);
  return ((data ?? []) as Omit<DuplicateCandidate, "likely">[]).map((d) => ({
    ...d,
    likely: d.same_contact || (d.similarity ?? 0) >= min || (d.same_advocate && (d.similarity ?? 0) >= min - 0.05),
  }));
}
