// GET: complaints similar to this one (staff only; enforced again inside the database function).
// POST: compute embeddings for this complaint and any submitted complaint missing one, then GET.
// Results are complaints RECEIVED, not findings against anyone.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, requireApiRole, writeAudit } from "@/lib/api";
import { enforceRateLimit } from "@/lib/ai/client";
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
  return { computed: !!withVector, similar: data ?? [] };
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
