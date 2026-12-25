// POST (ACC staff): Pipeline G. Turns a pasted email, letter text or walk-in note into a draft
// structured complaint for the officer to check. Nothing is saved as a complaint here; the
// officer confirms in a separate step. Every extracted fact is checked against the text by code.
import { screenDistress } from "@/lib/ai/distress-classifier";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { AiFailure, enforceRateLimit } from "@/lib/ai/client";
import { runIntakeExtraction } from "@/lib/ai/pipelines";
import { buildIntakeReview } from "@/lib/intake/review";
import { findContacts } from "@/lib/intake/quotes";
import { findDuplicates } from "@/lib/intake/server";

const Body = z.object({
  channel: z.enum(["email", "letter", "walk_in", "phone"]),
  received_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  text: z.string().trim().min(40, "Please paste the full message (at least a few sentences).").max(30_000),
});

export async function POST(req: Request) {
  try {
    const { supabase, user } = await requireApiRole(["officer", "supervisor"]);
    const body = await parseBody(req, Body);
    await enforceRateLimit(user.id);

    let res;
    try {
      res = await runIntakeExtraction({ userId: user.id, text: body.text, channel: body.channel, receivedOn: body.received_on });
    } catch (e) {
      if (e instanceof AiFailure) throw new ApiError(502, "The AI could not read this message right now. You can try again, or fill in the form by hand.");
      throw e;
    }
    const review = buildIntakeReview(res.data, body.text);
    const contacts = findContacts(body.text, ["acc@ag.go.ke"]);
    const duplicates = await findDuplicates(
      supabase,
      {
        suggested_category: review.form.category as never,
        case_type: review.form.case_type || null,
        issues_raised: review.form.issues_raised.map((i) => i.text),
        chronology: review.form.chronology.map((c) => ({ date: c.date, fact: c.fact, milestone_id: null, source: "from_email" as const })),
        outcome_sought: review.form.outcome_sought,
        advocate_details: { name: review.form.advocate.name || null, lsk_number: review.form.advocate.lsk_number || null, firm: null },
        complainant_details: { name: review.form.complainant.name || null, phone: null, email: null, county: null },
      },
      { phone: contacts.phones[0], email: contacts.emails[0] },
    );
    await writeAudit(req, user.id, "intake_ai_run", "intake", null);

    return NextResponse.json({
      review,
      contacts,
      duplicates,
      language: res.data.language,
      confidence: res.data.confidence,
      // The pattern screen, or the model's own reading for indirect wording the patterns miss.
      distress: screenDistress(body.text) || res.data.safety_concern,
      model: res.model,
    });
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 60;
