// Texts the complainant when their complaint's status changes. Never blocks or fails the staff
// action: it runs after the response, and a failed text is only written to the audit log.
import "server-only";
import { createAdminClient } from "@/lib/db/admin";
import { kenyanMobile, SMS_STATUSES, statusSms, type SmsStatus } from "./messages";
import { sendSms, smsEnabled } from "./send";

export async function notifyStatusBySms(complaintId: string, status: string): Promise<void> {
  if (!smsEnabled() || !SMS_STATUSES.includes(status as SmsStatus)) return;
  const db = createAdminClient();
  const { data } = await db
    .from("complaints")
    .select("reference_number, complainant_id, complainant_contact, structured_json")
    .eq("id", complaintId)
    .maybeSingle();
  if (!data) return;
  const c = data as {
    reference_number: string | null;
    complainant_id: string | null;
    complainant_contact: { phone?: string | null } | null;
    structured_json: { complainant_details?: { phone?: string | null } } | null;
  };
  if (!c.reference_number) return;

  let phone: string | null = null;
  let lang: "en" | "sw" = "en";
  if (c.complainant_id) {
    const { data: p } = await db.from("profiles").select("phone, preferred_language").eq("id", c.complainant_id).maybeSingle();
    const prof = p as { phone: string | null; preferred_language: string | null } | null;
    phone = kenyanMobile(prof?.phone);
    lang = prof?.preferred_language === "sw" ? "sw" : "en";
  } else {
    phone = kenyanMobile(c.complainant_contact?.phone ?? c.structured_json?.complainant_details?.phone);
  }
  if (!phone) return;

  const r = await sendSms(phone, statusSms(status as SmsStatus, c.reference_number, { lang, hasAccount: !!c.complainant_id }));
  // The audit log records that a text went, never the number or the words.
  await db.from("audit_log").insert({ actor_id: null, action: `sms_${r.ok ? "sent" : "failed"}:${status}`, object_type: "complaint", object_id: complaintId } as never);
}
