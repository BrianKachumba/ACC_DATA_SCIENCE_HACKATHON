// POST: add a milestone (text, or a confirmed audio transcript). Spec 9.7.
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, loadOwnedCase, parseBody, requireApiRole } from "@/lib/api";
import { detectDistress } from "@/lib/ai/safety";

const Body = z.object({
  occurred_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  kind: z.enum(["event", "advocate_advice", "decision", "document", "payment", "other"]),
  source: z.enum(["text", "audio"]).default("text"),
  raw_text: z.string().trim().min(3).max(10000),
  transcript_confirmed: z.boolean().default(true),
  advocate_advice_text: z.string().trim().max(5000).optional().nullable(),
});

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const body = await parseBody(req, Body);

    if (detectDistress(`${body.raw_text} ${body.advocate_advice_text ?? ""}`)) {
      return NextResponse.json({ safety: true });
    }
    // Audio milestones must have the transcript confirmed by the user before saving.
    if (body.source === "audio" && !body.transcript_confirmed) {
      return NextResponse.json({ error: "Please read and confirm the transcript first." }, { status: 400 });
    }

    const { data, error } = await supabase
      .from("milestones")
      .insert({
        case_id: c.id,
        occurred_on: body.occurred_on,
        kind: body.kind,
        source: body.source,
        raw_text: body.raw_text,
        transcript_confirmed: true,
        advocate_advice_text: body.advocate_advice_text || null,
      })
      .select("*")
      .single();
    if (error) throw error;
    return NextResponse.json({ milestone: data });
  } catch (e) {
    return handleError(e);
  }
}
