// The evidence desk.
//   POST (form: file, ok_to_read)   store a paper and read it twice
//   PATCH { doc_id, fields }        the officer confirms or corrects what it says
//   DELETE { doc_id }               remove a paper that was added by mistake (not yet confirmed)
import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { z } from "zod";
import { ApiError, handleError, parseBody, writeAudit } from "@/lib/api";
import { enforceRateLimit } from "@/lib/ai/client";
import { createAdminClient } from "@/lib/db/admin";
import { openCase } from "@/lib/staff/access";
import { FIELDS, Reading, fieldAgrees, type Field } from "@/lib/staff/evidence";
import { combine, readTwice, type TwoReadings } from "@/lib/staff/evidence-ai";

const MAX = 4 * 1024 * 1024; // Vercel rejects larger bodies
const KINDS: { mime: string; ext: string; magic: (b: Uint8Array) => boolean }[] = [
  { mime: "application/pdf", ext: "pdf", magic: (b) => b[0] === 0x25 && b[1] === 0x50 && b[2] === 0x44 && b[3] === 0x46 },
  { mime: "image/png", ext: "png", magic: (b) => b[0] === 0x89 && b[1] === 0x50 && b[2] === 0x4e && b[3] === 0x47 },
  { mime: "image/jpeg", ext: "jpg", magic: (b) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff },
];

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user, complaint } = await openCase(id, { work: true });
    const form = await req.formData().catch(() => null);
    const file = form?.get("file");
    if (!(file instanceof File)) throw new ApiError(400, "Choose a file.");
    if (file.size > MAX) throw new ApiError(413, "This file is over 4 MB.");
    const bytes = new Uint8Array(await file.arrayBuffer());
    // By content, not by the name or the type the browser claims.
    const kind = KINDS.find((k) => k.magic(bytes));
    if (!kind) throw new ApiError(400, "Use a PDF, a PNG or a JPEG.");
    const okToRead = form?.get("ok_to_read") === "yes";
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    const db = createAdminClient();
    const { count } = await db.from("complaint_documents").select("id", { count: "exact", head: true }).eq("complaint_id", id).eq("sha256", sha256);
    if (count) throw new ApiError(409, "This exact file is already on the complaint.");
    const path = `${complaint.id}/${sha256.slice(0, 32)}.${kind.ext}`;
    const up = await db.storage.from("case-papers").upload(path, bytes, { contentType: kind.mime, upsert: true });
    if (up.error) throw new ApiError(502, "The file could not be stored. Check that migration 0015 is applied, then try again.");

    let r: TwoReadings;
    if (kind.mime !== "application/pdf" && !okToRead) r = { a: null, b: null, readers: { a: "not sent to the AI", b: "not sent to the AI" }, ...combine(null, null) };
    else {
      await enforceRateLimit(user.id).catch(() => null);
      r = await readTwice(bytes, kind.mime, user.id);
    }
    const { data, error } = await db
      .from("complaint_documents")
      .insert({ complaint_id: id, uploaded_by: user.id, file_name: file.name.replace(/[^\w .()-]/g, "_").slice(0, 120), file_type: kind.mime, size_bytes: file.size, sha256, storage_path: path, reading_a: r.a, reading_b: r.b, readers: r.readers, agreed: r.agreed, check_fields: r.check } as never)
      .select("*")
      .single();
    if (error) throw error;
    await writeAudit(req, user.id, "paper_added", "complaint", id);
    return NextResponse.json({ document: data });
  } catch (e) {
    return handleError(e);
  }
}

const Fields = z.object({ doc_type: Reading.shape.doc_type, amount: z.number().positive().max(1e10).nullable(), date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable(), payer: z.string().trim().max(120).nullable(), payee: z.string().trim().max(120).nullable(), ref: z.string().trim().max(60).nullable() });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user } = await openCase(id, { work: true });
    const b = await parseBody(req, z.object({ doc_id: z.string().uuid(), fields: Fields }));
    const db = createAdminClient();
    const { data: d } = await db.from("complaint_documents").select("agreed, check_fields").eq("id", b.doc_id).eq("complaint_id", id).maybeSingle();
    if (!d) throw new ApiError(404, "Paper not found.");
    const { agreed, check_fields } = d as { agreed: Reading; check_fields: Field[] };
    // Fields both readings agreed on and the officer still changed: our real error rate.
    const corrected = FIELDS.filter((f) => !check_fields.includes(f) && !fieldAgrees(f, b.fields as Reading, agreed));
    const { error } = await db.from("complaint_documents").update({ fields: b.fields, corrected_fields: corrected, confirmed_by: user.id, confirmed_at: new Date().toISOString() } as never).eq("id", b.doc_id);
    if (error) throw error;
    await writeAudit(req, user.id, "paper_confirmed", "complaint", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user } = await openCase(id, { work: true });
    const { doc_id } = await parseBody(req, z.object({ doc_id: z.string().uuid() }));
    const db = createAdminClient();
    const { data } = await db.from("complaint_documents").delete().eq("id", doc_id).eq("complaint_id", id).is("confirmed_at", null).select("storage_path");
    const row = (data as { storage_path: string }[] | null)?.[0];
    if (!row) throw new ApiError(409, "A confirmed paper is part of the record and cannot be removed.");
    await db.storage.from("case-papers").remove([row.storage_path]);
    await writeAudit(req, user.id, "paper_removed", "complaint", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
export const maxDuration = 60;
