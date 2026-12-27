// GET: complaints similar to this one (staff only; enforced again inside the database function).
// POST: compute embeddings for this complaint and any submitted complaint missing one, then GET.
// Results are complaints RECEIVED, not findings against anyone.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, requireApiRole, writeAudit } from "@/lib/api";
import { enforceRateLimit } from "@/lib/ai/client";
import { nearest } from "@/lib/staff/linked";
import { packText } from "@/lib/triage-fallback";
import { normaliseLsk } from "@/lib/lsk";
import type { ComplaintPack } from "@/lib/ai/schemas";
import { embedWithBackfill } from "@/lib/similar";

type Ctx = { params: Promise<{ id: string }> };

async function load(supabase: Awaited<ReturnType<typeof requireApiRole>>["supabase"], id: string) {
  if (!z.string().uuid().safeParse(id).success) throw new ApiError(400, "Invalid complaint id.");
  const [{ data: me }, { data: withVector }, { data, error }] = await Promise.all([
    supabase.from("complaints").select("id").eq("id", id).maybeSingle(),
    supabase.from("complaints").select("id").eq("id", id).not("embedding", "is", null).maybeSingle(),
    supabase.rpc("similar_complaints", { p_complaint: id, p_limit: 5 }),
  ]);
  if (!me) throw new ApiError(404, "Complaint not found.");
  if (error) throw error;
  // By shared words, with no AI: always available, and it can say which words the two share.
  const { data: all } = await supabase.from("complaints").select("id, reference_number, category, status, submitted_at, structured_json").neq("status", "draft").limit(1000);
  const rows = (all ?? []) as { id: string; reference_number: string; category: string | null; status: string; submitted_at: string; structured_json: ComplaintPack }[];
  const words = nearest(rows.map((r) => ({ id: r.id, text: packText(r.structured_json), lsk: normaliseLsk(r.structured_json?.advocate_details?.lsk_number) })), id, 4).map((n) => {
    const r = rows.find((x) => x.id === n.other)!;
    return { id: r.id, reference_number: r.reference_number, category: r.category, status: r.status, submitted_at: r.submitted_at, similarity: n.similarity, same_advocate: n.sameAdvocate, percentile: n.percentile, shared: n.shared };
  });
  return { computed: !!withVector, similar: data ?? [], words };
}

export async function GET(_req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { supabase } = await requireApiRole(["officer", "supervisor"]);
    return NextResponse.json(await load(supabase, id));
  } catch (e) {
    return handleError(e);
  }
}

export async function POST(req: Request, { params }: Ctx) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["officer", "supervisor"]);
    const { data: c } = await supabase.from("complaints").select("id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    await enforceRateLimit(user.id);
    const embedded = await embedWithBackfill(c.id);
    await writeAudit(req, user.id, "similarity_computed", "complaint", c.id);
    return NextResponse.json({ embedded, ...(await load(supabase, id)) });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
