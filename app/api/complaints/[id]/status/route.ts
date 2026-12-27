// PATCH: move a complaint's status. Only transitions in the allowed table are accepted
// (Spec 11.4). Every transition writes a complaint_events row and an audit_log row.
import { NextResponse, after } from "next/server";
import { notifyStatusBySms } from "@/lib/sms/notify";
import { messageComplainant, type Delivery } from "@/lib/notify/outbound";
import { loadCaseFile } from "@/lib/staff/case-file";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { COMPLAINT_STATUSES, NOT_TAKEN, NOT_YOURS, canWorkCase, findTransition, isReturn } from "@/lib/workflow/status";

const Body = z.object({
  to: z.enum(COMPLAINT_STATUSES),
  note: z.string().trim().max(4000).optional(),
});

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    const body = await parseBody(req, Body);

    const { data: c } = await supabase.from("complaints").select("id, status, assigned_officer_id").eq("id", id).single();
    if (!c) throw new ApiError(404, "Complaint not found.");

    const t = findTransition(c.status, body.to, profile.role);
    if (!t) throw new ApiError(400, `Moving from ${c.status} to ${body.to} is not allowed for your role.`);
    if (t.requiresNote && !body.note) throw new ApiError(400, "Please add a note explaining this step.");
    // Only the assigned officer or a supervisor works a case. Starting a review on an unassigned
    // complaint takes it, below.
    const taking = c.status === "submitted" && body.to === "under_review" && !c.assigned_officer_id;
    if (!taking && !canWorkCase({ id: user.id, role: profile.role }, c)) throw new ApiError(403, c.assigned_officer_id ? NOT_YOURS : NOT_TAKEN);
    if ((body.to === "resolved" || body.to === "referred") && profile.role === "officer" && (await loadCaseFile(c.id))?.actions.includes("check_before_closing")) {
      throw new ApiError(403, "An office rule says a supervisor checks this complaint before it is marked resolved or referred. Add a note with your recommendation; the supervisor can finish it.");
    }
    const returned = isReturn(c.status, body.to);

    const patch: Record<string, unknown> = { status: body.to };
    // Taking a submitted complaint into review assigns it to the officer if unassigned.
    if (c.status === "submitted" && body.to === "under_review" && !c.assigned_officer_id) patch.assigned_officer_id = user.id;

    const { error } = await supabase.from("complaints").update(patch).eq("id", c.id);
    if (error) throw error;

    const events = [
      { complaint_id: c.id, actor_id: user.id, event_type: "status_change", payload_json: { from: c.status, to: body.to, note: returned ? null : (body.note ?? null), ...(returned ? { returned: true } : {}) } },
    ];
    // Why a supervisor sent it back is between ACC staff, so it is a private note: the complainant
    // sees only that their complaint is under review again.
    if (returned) events.push({ complaint_id: c.id, actor_id: user.id, event_type: "note", payload_json: { text: `Sent back for more work: ${body.note}` } as never });
    if (body.to === "info_requested") {
      events.push({ complaint_id: c.id, actor_id: user.id, event_type: "info_request", payload_json: { from: c.status, to: body.to, note: body.note ?? null } });
    }
    const { error: e2 } = await supabase.from("complaint_events").insert(events);
    if (e2) throw e2;
    await writeAudit(req, user.id, `status:${c.status}->${body.to}`, "complaint", c.id);
    // An information request goes to the complainant by text with the officer's own words, and the
    // officer sees at once whether it was delivered. Other status changes get the short status text
    // after the response.
    let deliveries: Delivery[] = [];
    if (body.to === "info_requested" && body.note) {
      try {
        deliveries = await messageComplainant({ complaintId: c.id, body: body.note, actorId: user.id, isRequest: true });
      } catch (e) {
        console.error("message failed", e);
      }
    } else {
      after(async () => {
        try {
          await notifyStatusBySms(c.id, body.to);
        } catch (e) {
          console.error("sms failed", e);
        }
      });
    }

    return NextResponse.json({ ok: true, deliveries });
  } catch (e) {
    return handleError(e);
  }
}
