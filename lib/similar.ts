// Similar-complaint detection: embed a complaint's wording and store it (service role, after
// the route has checked the caller). Backfill fills complaints that have no embedding yet.
import "server-only";
import { createAdminClient } from "@/lib/db/admin";
import { embed } from "@/lib/ai/client";
import { complaintEmbeddingText } from "@/lib/similar-text";
import type { ComplaintPack } from "@/lib/ai/schemas";

type Row = { id: string; structured_json: ComplaintPack };

export async function embedComplaints(rows: Row[]) {
  const usable = rows.map((r) => ({ id: r.id, text: complaintEmbeddingText(r.structured_json) })).filter((r) => r.text.length > 20);
  if (usable.length === 0) return 0;
  const admin = createAdminClient();
  let done = 0;
  for (let i = 0; i < usable.length; i += 16) {
    const batch = usable.slice(i, i + 16);
    const vectors = await embed(batch.map((b) => b.text));
    for (const [j, b] of batch.entries()) {
      const { error } = await admin.from("complaints").update({ embedding: JSON.stringify(vectors[j]) } as never).eq("id", b.id);
      if (!error) done++;
    }
  }
  return done;
}

/** Embed this complaint (always) plus up to `limit` submitted complaints still missing an embedding. */
export async function embedWithBackfill(complaintId: string, limit = 40) {
  const admin = createAdminClient();
  const [{ data: me }, { data: missing }] = await Promise.all([
    admin.from("complaints").select("id, structured_json").eq("id", complaintId).neq("status", "draft").maybeSingle(),
    admin.from("complaints").select("id, structured_json").neq("status", "draft").is("embedding", null).neq("id", complaintId).limit(limit),
  ]);
  const rows = [...(me ? [me] : []), ...(missing ?? [])] as Row[];
  return embedComplaints(rows);
}
