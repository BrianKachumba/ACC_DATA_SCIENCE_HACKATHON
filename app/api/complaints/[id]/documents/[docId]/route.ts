// GET: open a paper. The person is checked, the view is logged, and the link works for one minute.
import { NextResponse } from "next/server";
import { ApiError, handleError, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { openCase } from "@/lib/staff/access";

export async function GET(req: Request, { params }: { params: Promise<{ id: string; docId: string }> }) {
  try {
    const { id, docId } = await params;
    const { user } = await openCase(id, { work: false });
    const db = createAdminClient();
    const { data } = await db.from("complaint_documents").select("storage_path").eq("id", docId).eq("complaint_id", id).maybeSingle();
    if (!data) throw new ApiError(404, "Paper not found.");
    const { data: link, error } = await db.storage.from("case-papers").createSignedUrl((data as { storage_path: string }).storage_path, 60);
    if (error || !link) throw new ApiError(502, "The file could not be opened.");
    await writeAudit(req, user.id, "paper_opened", "complaint", id);
    return NextResponse.redirect(link.signedUrl);
  } catch (e) {
    return handleError(e);
  }
}
