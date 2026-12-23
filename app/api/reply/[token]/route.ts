// POST: the advocate sends their response through a reply link. No account: the token is the
// key, it works for one response, and only until it expires or ACC staff withdraw it.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { auditAnonymous, findReplyLink } from "@/lib/reply/server";

const Body = z.object({
  name: z.string().trim().min(2).max(120),
  text: z.string().trim().min(20, "Please write at least a few sentences.").max(10000),
  confirm: z.literal(true),
});

export async function POST(req: Request, { params }: { params: Promise<{ token: string }> }) {
  try {
    const { token } = await params;
    const found = await findReplyLink(token);
    if (!found) throw new ApiError(404, "This link is not valid.");
    if (found.state === "answered") throw new ApiError(409, "A response has already been sent with this link.");
    if (found.state !== "active") throw new ApiError(410, "This link has expired or was withdrawn. Please contact the ACC for a new one.");
    const body = await parseBody(req, Body);
    const { error } = await createAdminClient()
      .from("advocate_responses")
      .insert({ complaint_id: found.link.complaint_id, link_id: found.link.id, responder_name: body.name, response_text: body.text } as never);
    // A second submission racing the first hits the unique link_id and is refused.
    if (error) throw error.code === "23505" ? new ApiError(409, "A response has already been sent with this link.") : error;
    await auditAnonymous("advocate_responded", found.link.complaint_id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
