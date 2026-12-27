// POST: ACC staff send a message.
//   { recipient: "complainant", body }                       → complaint page + SMS
//   { recipient: "advocate", body, phone?, email?, include_reply_link? } → SMS + email
// The advocate's phone and email are saved on the complaint for next time. With
// include_reply_link, a fresh reply link is made (any earlier working link is withdrawn) and added.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { hashReplyToken, newReplyToken, replyDates } from "@/lib/reply/token";
import { publicBaseUrl } from "@/lib/site-url";
import { messageAdvocate, messageComplainant } from "@/lib/notify/outbound";
import { NOT_TAKEN, NOT_YOURS, canWorkCase } from "@/lib/workflow/status";
import { bodyHash, loadCaseFile } from "@/lib/staff/case-file";
import { checkLetter } from "@/lib/staff/letter-check";
import type { ComplaintPack } from "@/lib/ai/schemas";

const OPEN = new Set(["submitted", "under_review", "info_requested"]);

const Body = z.discriminatedUnion("recipient", [
  z.object({ recipient: z.literal("complainant"), body: z.string().trim().min(2).max(1000) }),
  z.object({
    recipient: z.literal("advocate"),
    body: z.string().trim().min(2).max(2000),
    phone: z.string().trim().max(30).optional().nullable(),
    email: z.string().trim().max(200).optional().nullable(),
    include_reply_link: z.boolean().optional(),
    /** A supervisor sending a letter the checker would stop: why it is right to send it. */
    override_reason: z.string().trim().min(5).max(500).optional(),
  }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    const body = await parseBody(req, Body);
    // Read with the staff member's own rights, so RLS decides whether they may see it.
    const { data: c } = await supabase.from("complaints").select("id, status, reference_number, structured_json, assigned_officer_id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");
    if (!canWorkCase({ id: user.id, role: profile.role }, c)) throw new ApiError(403, c.assigned_officer_id ? NOT_YOURS : NOT_TAKEN);

    if (body.recipient === "complainant") {
      const deliveries = await messageComplainant({ complaintId: c.id, body: body.body, actorId: user.id, isRequest: false });
      await writeAudit(req, user.id, "message_complainant", "complaint", c.id);
      return NextResponse.json({ deliveries });
    }

    if (!body.phone && !body.email) throw new ApiError(400, "Enter the advocate's mobile number or email address.");
    const db = createAdminClient();

    // The letter check, run here whatever the page did. ok: sent. Anything else needs a supervisor:
    // either one approved this exact wording, or the sender is one and gives a reason.
    const file = await loadCaseFile(c.id);
    const check = file ? checkLetter(body.body, { file: file.file, ledger: file.ledger, lawOnFile: file.lawOnFile }) : null;
    let approvedLetter: string | null = null;
    if (check && file && (check.verdict !== "ok" || (file.actions.includes("check_letters") && profile.role !== "supervisor"))) {
      const { data: ok } = await db.from("staff_letters").select("id").eq("complaint_id", c.id).eq("body_hash", bodyHash(body.body)).eq("status", "approved").limit(1).maybeSingle();
      approvedLetter = (ok as { id: string } | null)?.id ?? null;
      if (!approvedLetter && !(profile.role === "supervisor" && body.override_reason)) {
        throw new ApiError(409, check.verdict === "ok" ? "An office rule says a supervisor approves letters on this complaint." : "The letter check found something. Fix it, or ask a supervisor to approve this wording.", { check, needs_approval: true });
      }
      if (!approvedLetter) await db.from("staff_letters").insert({ complaint_id: c.id, created_by: user.id, body: body.body, body_hash: bodyHash(body.body), verdict: check.verdict, findings: check.findings.filter((f) => f.level !== "ok"), reason: body.override_reason, status: "sent", reviewed_by: user.id, reviewed_at: new Date().toISOString() } as never);
    }
    await db.from("complaints").update({ advocate_contact: { phone: body.phone || null, email: body.email || null } } as never).eq("id", c.id);

    const pack = c.structured_json as ComplaintPack;
    let replyUrl: string | null = null;
    let respondBy: string | null = null;
    if (body.include_reply_link) {
      if (!OPEN.has(c.status)) throw new ApiError(409, "A reply link can only be made for an open complaint.");
      const now = new Date();
      await db.from("advocate_reply_links").update({ revoked_at: now.toISOString() } as never).eq("complaint_id", c.id).is("revoked_at", null).gt("expires_at", now.toISOString());
      const token = newReplyToken();
      const dates = replyDates(now);
      const { error } = await db.from("advocate_reply_links").insert({
        complaint_id: c.id,
        token_hash: hashReplyToken(token),
        advocate_name: pack.advocate_details?.name ?? null,
        advocate_lsk: pack.advocate_details?.lsk_number ?? null,
        created_by: user.id,
        respond_by: dates.respondBy,
        expires_at: dates.expiresAt,
      } as never);
      if (error) throw error;
      replyUrl = `${publicBaseUrl(new URL(req.url).origin)}/reply/${token}`;
      respondBy = dates.respondBy;
      await writeAudit(req, user.id, "advocate_link_created", "complaint", c.id);
    }

    const deliveries = await messageAdvocate({
      complaintId: c.id,
      reference: c.reference_number ?? "",
      advocateName: pack.advocate_details?.name ?? null,
      body: body.body,
      phone: body.phone ?? null,
      email: body.email ?? null,
      replyUrl,
      respondBy,
      actorId: user.id,
    });
    // An approval is used once.
    if (approvedLetter) await db.from("staff_letters").update({ status: "sent" } as never).eq("id", approvedLetter);
    await writeAudit(req, user.id, "message_advocate", "complaint", c.id);
    return NextResponse.json({ deliveries, replyUrl });
  } catch (e) {
    return handleError(e);
  }
}
