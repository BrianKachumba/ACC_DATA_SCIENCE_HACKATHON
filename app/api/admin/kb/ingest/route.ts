// POST (admin only): ingest one knowledge base document sent as the kb/*.md text format.
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { embed } from "@/lib/ai/client";
import { ingestKbText } from "@/lib/kb/ingest";

export const maxDuration = 60;

export async function POST(req: Request) {
  try {
    const { user } = await requireApiRole(["admin"]);
    const { text } = await parseBody(req, z.object({ text: z.string().min(50).max(2_000_000) }));
    const result = await ingestKbText(createAdminClient() as never, embed, text);
    await writeAudit(req, user.id, "kb_ingest", "kb_document", null);
    return NextResponse.json(result);
  } catch (e) {
    if (e instanceof Error && !("status" in e)) return NextResponse.json({ error: e.message }, { status: 400 });
    return handleError(e);
  }
}
