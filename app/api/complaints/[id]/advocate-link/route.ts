// POST: ACC staff make a reply link for the advocate (any earlier working link is withdrawn).
// PATCH { linkId }: withdraw a link. The token is returned once and never stored.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { hashReplyToken, newReplyToken, replyDates } from "@/lib/reply/token";
import { publicBaseUrl } from "@/lib/site-url";
import { NOT_TAKEN, NOT_YOURS, canWorkCase } from "@/lib/workflow/status";
import type { ComplaintPack } from "@/lib/ai/schemas";

const OPEN = new Set(["submitted", "under_review", "info_requested"]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    // Read with the staff member's own rights first, so RLS decides whether they may see it.
    const { data: c } = await supabase.from("complaints").select("id, status, structured_json, assigned_officer_id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    if (!canWorkCase({ id: user.id, role: profile.role }, c)) throw new ApiError(403, c.assigned_officer_id ? NOT_YOURS : NOT_TAKEN);
    if (!OPEN.has(c.status)) throw new ApiError(409, "A reply link can only be made for an open complaint.");
    const pack = c.structured_json as ComplaintPack;

    const db = createAdminClient();
    const now = new Date();
    await db.from("advocate_reply_links").update({ revoked_at: now.toISOString() } as never).eq("complaint_id", c.id).is("revoked_at", null).gt("expires_at", now.toISOString());

    const token = newReplyToken();
    const { respondBy, expiresAt } = replyDates(now);
    const { data: link, error } = await db
      .from("advocate_reply_links")
      .insert({
        complaint_id: c.id,
        token_hash: hashReplyToken(token),
        advocate_name: pack.advocate_details?.name ?? null,
        advocate_lsk: pack.advocate_details?.lsk_number ?? null,
        created_by: user.id,
        respond_by: respondBy,
        expires_at: expiresAt,
      } as never)
      .select("id")
      .single();
    if (error) throw error;
    await writeAudit(req, user.id, "advocate_link_created", "complaint", c.id);
    const base = publicBaseUrl(new URL(req.url).origin);
    return NextResponse.json({ linkId: (link as { id: string }).id, token, url: `${base}/reply/${token}`, respondBy, expiresAt });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    const { linkId } = await parseBody(req, z.object({ linkId: z.string().uuid() }));
    const { data: c } = await supabase.from("complaints").select("id, assigned_officer_id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    if (!canWorkCase({ id: user.id, role: profile.role }, c)) throw new ApiError(403, c.assigned_officer_id ? NOT_YOURS : NOT_TAKEN);
    const { error } = await createAdminClient()
      .from("advocate_reply_links")
      .update({ revoked_at: new Date().toISOString() } as never)
      .eq("id", linkId)
      .eq("complaint_id", c.id)
      .is("revoked_at", null);
    if (error) throw error;
    await writeAudit(req, user.id, "advocate_link_withdrawn", "complaint", c.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
