// Letters to the advocate.
//   POST { action: "check", body }                     look every value up on the file
//   POST { action: "draft", purpose, lang, note, reply_by }  draft one to edit
//   POST { action: "ask", body, reason }               ask a supervisor to approve this exact wording
//   PATCH { letter_id, decision, note }                a supervisor approves it or sends it back
// Sending itself is in ../messages, which runs the same check again.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { enforceRateLimit } from "@/lib/ai/client";
import { createAdminClient } from "@/lib/db/admin";
import { openCase } from "@/lib/staff/access";
import { bodyHash, loadCaseFile } from "@/lib/staff/case-file";
import { checkLetter } from "@/lib/staff/letter-check";
import { draftLetter } from "@/lib/staff/letter-draft";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("check"), body: z.string().trim().min(2).max(2000) }),
  z.object({ action: z.literal("draft"), purpose: z.enum(["first", "reminder", "clarify"]), lang: z.enum(["en", "sw"]), note: z.string().trim().max(500).default(""), reply_by: z.string().regex(/^\d{4}-\d{2}-\d{2}$/) }),
  z.object({ action: z.literal("ask"), body: z.string().trim().min(2).max(2000), reason: z.string().trim().min(5).max(500) }),
]);

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, complaint } = await openCase(id, { work: true });
    const b = await parseBody(req, Body);
    const c = await loadCaseFile(id);
    if (!c) throw new ApiError(404, "Complaint not found.");
    if (b.action === "draft") {
      const ahead = (Date.parse(b.reply_by) - Date.now()) / 86_400_000;
      if (ahead < 0 || ahead > 90) throw new ApiError(400, "Choose a reply date in the next 90 days.");
      await enforceRateLimit(user.id).catch(() => null); // over the limit: draftLetter still has the template
      const d = await draftLetter(c, { purpose: b.purpose, lang: b.lang, note: b.note, replyBy: b.reply_by, userId: user.id });
      await writeAudit(req, user.id, "letter_drafted", "complaint", id);
      return NextResponse.json(d);
    }
    const check = checkLetter(b.body, { file: c.file, ledger: c.ledger, lawOnFile: c.lawOnFile });
    const byRule = c.actions.includes("check_letters");
    if (b.action === "check") return NextResponse.json({ check, by_rule: byRule });
    const { error } = await createAdminClient()
      .from("staff_letters")
      .insert({ complaint_id: complaint.id, created_by: user.id, body: b.body, body_hash: bodyHash(b.body), verdict: check.verdict, findings: check.findings.filter((f) => f.level !== "ok"), reason: b.reason } as never);
    if (error) throw error;
    await writeAudit(req, user.id, "letter_approval_asked", "complaint", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user } = await requireApiRole(["supervisor"]);
    const b = await parseBody(req, z.object({ letter_id: z.string().uuid(), decision: z.enum(["approve", "return"]), note: z.string().trim().max(500).default("") }));
    if (b.decision === "return" && b.note.length < 3) throw new ApiError(400, "Say what needs to change.");
    const { data, error } = await createAdminClient()
      .from("staff_letters")
      .update({ status: b.decision === "approve" ? "approved" : "returned", reviewed_by: user.id, reviewed_at: new Date().toISOString(), review_note: b.note || null } as never)
      .eq("id", b.letter_id)
      .eq("complaint_id", id)
      .eq("status", "waiting")
      .select("id");
    if (error) throw error;
    if (!data?.length) throw new ApiError(409, "This letter was already decided.");
    await writeAudit(req, user.id, b.decision === "approve" ? "letter_approved" : "letter_returned", "complaint", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
export const maxDuration = 60;
