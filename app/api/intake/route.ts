// POST (ACC staff): register a complaint the ACC received by email, letter, walk-in or phone,
// after the officer has checked the AI's draft. The database checks the officer is registering
// it in their own name and sets the reference number and the due date (from the received date).
// Triage and the similarity embedding then run exactly as for portal complaints.
import { NextResponse, after } from "next/server";
import { notifyStatusBySms } from "@/lib/sms/notify";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { intakeToPack } from "@/lib/intake/review";
import { acknowledgement } from "@/lib/intake/ack";
import { runAndSaveTriage } from "@/lib/triage";
import { embedWithBackfill } from "@/lib/similar";

const s = (max: number) => z.string().trim().max(max).nullable();
const Body = z.object({
  channel: z.enum(["email", "letter", "walk_in", "phone"]),
  received_on: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  source_text: z.string().trim().min(20).max(30_000),
  file_name: s(200),
  read_back: z.boolean(),
  contact: z.object({ name: s(200), phone: s(40), email: s(200), county: s(100) }),
  advocate: z.object({ name: s(200), lsk_number: s(60), firm: s(200) }),
  case_type: s(100),
  category: z.enum(COMPLAINT_CATEGORIES),
  chronology: z.array(z.object({ date: z.string().max(20), fact: z.string().max(1000) })).max(30),
  issues_raised: z.array(z.string().max(1000)).min(1, "Add at least one issue raised.").max(15),
  documents_list: z.array(z.string().max(500)).max(20),
  outcome_sought: z.string().max(2000),
  missing_information: z.array(z.string().max(500)).max(15),
  facts_verified: z.number().int().min(0).max(500),
  facts_total: z.number().int().min(0).max(500),
});

function receivedAt(day: string): string {
  // Today: now. An earlier day: 09:00 Nairobi time on that day. The database refuses future dates.
  const todayKe = new Date().toLocaleDateString("en-CA", { timeZone: "Africa/Nairobi" });
  return day >= todayKe ? new Date().toISOString() : new Date(`${day}T09:00:00+03:00`).toISOString();
}

export async function POST(req: Request) {
  try {
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    const b = await parseBody(req, Body);
    if (!b.contact.phone && !b.contact.email) {
      throw new ApiError(400, "Add a phone number or an email address, so the ACC can update the complainant.");
    }
    const pack = intakeToPack({ ...b, officer_name: profile.full_name ?? null });

    const { data: created, error } = await supabase
      .from("complaints")
      .insert({
        structured_json: pack,
        category: pack.suggested_category,
        status: "submitted",
        intake_channel: b.channel,
        received_at: receivedAt(b.received_on),
        intake_by: user.id,
        complainant_contact: pack.complainant_details,
      } as never)
      .select("id, reference_number, due_date")
      .single();
    if (error || !created) throw error ?? new Error("intake insert failed");
    const c = created as { id: string; reference_number: string; due_date: string | null };

    const { error: e2 } = await supabase
      .from("intake_sources")
      .insert({ complaint_id: c.id, source_text: b.source_text, file_name: b.file_name, file_type: b.file_name ? "pdf" : "text", created_by: user.id } as never);
    if (e2) console.error("intake source save failed", e2);
    await supabase.from("complaint_events").insert({
      complaint_id: c.id,
      actor_id: user.id,
      event_type: "status_change",
      payload_json: { from: null, to: "submitted", note: `Registered from ${b.channel.replace("_", "-")} received ${b.received_on}` },
    } as never);
    await writeAudit(req, user.id, "intake_confirmed", "complaint", c.id);

    after(async () => {
      try {
        await runAndSaveTriage(c.id);
      } catch (e) {
        console.error("triage failed", e);
      }
      try {
        await embedWithBackfill(c.id, 10);
      } catch (e) {
        console.error("complaint embedding failed", e);
      }
      try {
        await notifyStatusBySms(c.id, "submitted");
      } catch (e) {
        console.error("sms failed", e);
      }
    });

    const ackInput = {
      name: pack.complainant_details.name,
      advocateName: pack.advocate_details.name,
      channel: b.channel,
      receivedOn: b.received_on,
      reference: c.reference_number,
      dueDate: c.due_date,
      officerName: profile.full_name ?? null,
    };
    return NextResponse.json({
      complaintId: c.id,
      reference: c.reference_number,
      dueDate: c.due_date,
      acknowledgement: { en: acknowledgement(ackInput, "en"), sw: acknowledgement(ackInput, "sw") },
    });
  } catch (e) {
    return handleError(e);
  }
}

export const maxDuration = 60;
