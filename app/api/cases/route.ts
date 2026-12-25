// POST /api/cases: create a case with its intake data (Spec 9.4). Raw input is stored
// separately from any summary so the original is never lost.
import { screenDistress } from "@/lib/ai/distress-classifier";
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody, requireApiRole } from "@/lib/api";
import { CASE_TYPES, STAGES } from "@/lib/config/stages";

const Body = z.object({
  /** The person saw the emergency numbers and chose to continue (see lib/ai/distress-classifier.ts). */
  safety_ack: z.boolean().optional(),
  title: z.string().trim().min(2).max(120),
  case_type: z.enum(CASE_TYPES),
  county: z.string().max(60).optional().nullable(),
  court_or_forum: z.string().max(160).optional().nullable(),
  advocate_name: z.string().max(120).optional().nullable(),
  advocate_lsk_number: z.string().max(40).optional().nullable(),
  raw_description: z.string().trim().min(30, "Please describe your case in more detail.").max(20000),
  stage: z.enum(STAGES),
  language: z.enum(["en", "sw"]),
  assisted: z
    .object({
      centre: z.string().trim().min(2).max(120),
      desk_officer: z.string().trim().min(2).max(120),
      read_aloud_consent: z.literal(true),
    })
    .nullable()
    .optional(),
});

export async function POST(req: Request) {
  try {
    const { supabase, user } = await requireApiRole(["complainant"]);
    const body = await parseBody(req, Body);

    if (screenDistress(body.raw_description, body.safety_ack)) {
      return NextResponse.json({ safety: true }, { status: 200 });
    }

    const { data: c, error } = await supabase
      .from("cases")
      .insert({
        owner_id: user.id,
        title: body.title,
        case_type: body.case_type,
        county: body.county || null,
        court_or_forum: body.court_or_forum || null,
        advocate_name: body.advocate_name || null,
        advocate_lsk_number: body.advocate_lsk_number || null,
        assisted_json: body.assisted ? { ...body.assisted, at: new Date().toISOString() } : null,
        stage: body.stage,
        status: "draft",
      })
      .select("id")
      .single();
    if (error || !c) throw error ?? new Error("case insert failed");

    const { error: e2 } = await supabase.from("case_intake").insert({
      case_id: c.id,
      raw_description: body.raw_description,
      stage_selected: body.stage,
      language: body.language,
    });
    if (e2) throw e2;

    return NextResponse.json({ caseId: c.id });
  } catch (e) {
    return handleError(e);
  }
}
