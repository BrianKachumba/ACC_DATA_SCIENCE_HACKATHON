// POST: Pipeline E, draft a facts-only complaint pack from the confirmed case and the
// milestones the user chose to share. Saved as a DRAFT complaint the user then reviews.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, loadOwnedCase, parseBody, requireApiRole } from "@/lib/api";
import { translate } from "@/lib/i18n";
import { getLang } from "@/lib/i18n-server";
import { AiFailure, enforceRateLimit } from "@/lib/ai/client";
import { runComplaintDraft } from "@/lib/ai/pipelines";
import { loadCaseContext } from "@/lib/db/case-context";
import { ComplaintPack } from "@/lib/ai/schemas";
import { pickAdvocateLsk, pickAdvocateName } from "@/lib/lsk";

const Body = z.object({ shared_milestone_ids: z.array(z.string().uuid()).max(100) });

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const body = await parseBody(req, Body);
    await enforceRateLimit(user.id);
    const ctx = await loadCaseContext(supabase, c, profile.preferred_language);

    const ownIds = new Set(ctx.milestones.map((m) => m.id));
    const shared = body.shared_milestone_ids.filter((x) => ownIds.has(x));

    let res;
    try {
      res = await runComplaintDraft(user.id, ctx, shared);
    } catch (e) {
      if (e instanceof AiFailure) throw new ApiError(502, translate(await getLang(profile.preferred_language), "error.draft"));
      throw e;
    }

    const pack: ComplaintPack = {
      complainant_details: { name: profile.full_name, phone: profile.phone, email: user.email ?? null, county: c.county },
      case_type: c.case_type,
      assisted: c.assisted_json ? { centre: c.assisted_json.centre, desk_officer: c.assisted_json.desk_officer } : null,
      // The case record wins: the LSK number drives same-advocate matching and analytics, so an
      // AI-extracted number is kept only if it is well formed and appears in the person's own words.
      advocate_details: {
        name: pickAdvocateName(c.advocate_name, res.data.advocate_details.name),
        lsk_number: pickAdvocateLsk(
          c.advocate_lsk_number,
          res.data.advocate_details.lsk_number,
          JSON.stringify([ctx.summary, ctx.answersByStage, ctx.milestones.map((m) => m.raw_text)]),
        ),
        firm: res.data.advocate_details.firm,
      },
      suggested_category: res.data.suggested_category,
      chronology: res.data.chronology,
      issues_raised: res.data.issues_raised,
      documents_list: res.data.documents_list,
      outcome_sought: res.data.outcome_sought,
      missing_information: res.data.missing_information,
    };

    // One draft per case: update it if it exists.
    const { data: existing } = await supabase
      .from("complaints")
      .select("id")
      .eq("case_id", c.id)
      .eq("status", "draft")
      .maybeSingle();
    const row = { structured_json: pack, category: pack.suggested_category, shared_milestone_ids: shared };
    const q = existing
      ? supabase.from("complaints").update(row).eq("id", existing.id).select("id").single()
      : supabase.from("complaints").insert({ ...row, case_id: c.id, complainant_id: user.id, status: "draft" }).select("id").single();
    const { data: saved, error } = await q;
    if (error || !saved) throw error ?? new Error("complaint save failed");

    return NextResponse.json({ complaintId: saved.id, pack, confidence: res.data.confidence, missing_facts: res.data.missing_facts });
  } catch (e) {
    return handleError(e);
  }
}

// PATCH: save the user's edits to the draft pack (so it can be printed before submitting).
const SaveBody = z.object({
  complaint_id: z.string().uuid(),
  pack: ComplaintPack,
  shared_milestone_ids: z.array(z.string().uuid()).max(100),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["complainant"]);
    const c = await loadOwnedCase(supabase, id, user.id);
    const body = await parseBody(req, SaveBody);
    const { data: draft } = await supabase.from("complaints").select("id, status, case_id").eq("id", body.complaint_id).single();
    if (!draft || draft.case_id !== c.id) throw new ApiError(404, "Draft not found.");
    if (draft.status !== "draft") throw new ApiError(409, "This complaint has already been submitted.");
    const { error } = await supabase
      .from("complaints")
      .update({ structured_json: body.pack, category: body.pack.suggested_category, shared_milestone_ids: body.shared_milestone_ids })
      .eq("id", draft.id);
    if (error) throw error;
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}

// AI calls can take 10-30s: allow up to 60s on Vercel.
export const maxDuration = 60;
