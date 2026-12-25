// Sends staff messages and records every delivery attempt in outbound_messages.
//   complainant: shown on their complaint page + SMS (if a Kenyan mobile is known)
//   advocate:    SMS + email (whichever contacts staff entered)
// A failed or skipped channel never fails the staff action; it is recorded with its reason.
import "server-only";
import { randomUUID } from "crypto";
import { createAdminClient } from "@/lib/db/admin";
import { kenyanMobile } from "@/lib/sms/messages";
import { sendSms, smsEnabled } from "@/lib/sms/send";
import { cleanEmail, emailEnabled, sendEmail } from "./email";
import { advocateEmail, advocateSms, complainantSms } from "./compose";

export type Delivery = { channel: "dashboard" | "sms" | "email"; status: "sent" | "failed" | "skipped"; detail: string };

type Row = {
  complaint_id: string;
  batch_id: string;
  recipient: "complainant" | "advocate";
  channel: Delivery["channel"];
  to_address: string | null;
  subject: string | null;
  body: string;
  status: Delivery["status"];
  provider_status: string | null;
  created_by: string | null;
};

async function record(rows: Row[]) {
  if (rows.length) await createAdminClient().from("outbound_messages").insert(rows as never);
}

async function complainantContact(complaintId: string) {
  const db = createAdminClient();
  const { data } = await db.from("complaints").select("reference_number, complainant_id, complainant_contact, structured_json").eq("id", complaintId).maybeSingle();
  if (!data) return null;
  const c = data as {
    reference_number: string | null;
    complainant_id: string | null;
    complainant_contact: { phone?: string | null } | null;
    structured_json: { complainant_details?: { phone?: string | null } } | null;
  };
  let phone: string | null = null;
  let lang: "en" | "sw" = "en";
  if (c.complainant_id) {
    const { data: p } = await db.from("profiles").select("phone, preferred_language").eq("id", c.complainant_id).maybeSingle();
    const prof = p as { phone: string | null; preferred_language: string | null } | null;
    phone = kenyanMobile(prof?.phone) ?? kenyanMobile(c.structured_json?.complainant_details?.phone);
    lang = prof?.preferred_language === "sw" ? "sw" : "en";
  } else {
    phone = kenyanMobile(c.complainant_contact?.phone ?? c.structured_json?.complainant_details?.phone);
  }
  return { reference: c.reference_number ?? "", hasAccount: !!c.complainant_id, phone, lang };
}

/**
 * Message to the complainant. `isRequest` is an information request (already written to the
 * complaint's events, so it is on their page); otherwise a dashboard row is written here.
 */
export async function messageComplainant(opts: { complaintId: string; body: string; actorId: string; isRequest: boolean }): Promise<Delivery[]> {
  const who = await complainantContact(opts.complaintId);
  if (!who) return [];
  const batch = randomUUID();
  const base = { complaint_id: opts.complaintId, batch_id: batch, recipient: "complainant" as const, subject: null, created_by: opts.actorId };
  const rows: Row[] = [];
  const out: Delivery[] = [];

  if (!opts.isRequest) {
    rows.push({ ...base, channel: "dashboard", to_address: null, body: opts.body, status: "sent", provider_status: null });
    out.push({ channel: "dashboard", status: "sent", detail: who.hasAccount ? "On their complaint page" : "No HakiLens account: kept in the file only" });
  }

  const text = complainantSms(opts.body, who.reference, { lang: who.lang, hasAccount: who.hasAccount, isRequest: opts.isRequest });
  if (!smsEnabled()) {
    rows.push({ ...base, channel: "sms", to_address: who.phone, body: text, status: "skipped", provider_status: "SMS not configured" });
    out.push({ channel: "sms", status: "skipped", detail: "SMS not configured" });
  } else if (!who.phone) {
    rows.push({ ...base, channel: "sms", to_address: null, body: text, status: "skipped", provider_status: "No Kenyan mobile number on file" });
    out.push({ channel: "sms", status: "skipped", detail: "No Kenyan mobile number on file" });
  } else {
    const r = await sendSms(who.phone, text);
    rows.push({ ...base, channel: "sms", to_address: who.phone, body: text, status: r.ok ? "sent" : "failed", provider_status: r.status });
    out.push({ channel: "sms", status: r.ok ? "sent" : "failed", detail: r.status });
  }
  await record(rows);
  return out;
}

export async function messageAdvocate(opts: {
  complaintId: string;
  reference: string;
  advocateName: string | null;
  body: string;
  phone: string | null;
  email: string | null;
  replyUrl: string | null;
  respondBy: string | null;
  actorId: string;
}): Promise<Delivery[]> {
  const batch = randomUUID();
  const base = { complaint_id: opts.complaintId, batch_id: batch, recipient: "advocate" as const, created_by: opts.actorId };
  const rows: Row[] = [];
  const out: Delivery[] = [];
  const phone = kenyanMobile(opts.phone);
  const email = cleanEmail(opts.email);

  const sms = advocateSms(opts.body, opts.reference, opts.replyUrl);
  if (!phone) {
    rows.push({ ...base, channel: "sms", to_address: null, subject: null, body: sms, status: "skipped", provider_status: "No Kenyan mobile number" });
    out.push({ channel: "sms", status: "skipped", detail: "No Kenyan mobile number" });
  } else if (!smsEnabled()) {
    rows.push({ ...base, channel: "sms", to_address: phone, subject: null, body: sms, status: "skipped", provider_status: "SMS not configured" });
    out.push({ channel: "sms", status: "skipped", detail: "SMS not configured" });
  } else {
    const r = await sendSms(phone, sms);
    rows.push({ ...base, channel: "sms", to_address: phone, subject: null, body: sms, status: r.ok ? "sent" : "failed", provider_status: r.status });
    out.push({ channel: "sms", status: r.ok ? "sent" : "failed", detail: r.status });
  }

  const mail = advocateEmail({ body: opts.body, reference: opts.reference, advocateName: opts.advocateName, replyUrl: opts.replyUrl, respondBy: opts.respondBy });
  if (!email) {
    rows.push({ ...base, channel: "email", to_address: null, subject: mail.subject, body: mail.text, status: "skipped", provider_status: "No email address" });
    out.push({ channel: "email", status: "skipped", detail: "No email address" });
  } else if (!emailEnabled()) {
    rows.push({ ...base, channel: "email", to_address: email, subject: mail.subject, body: mail.text, status: "skipped", provider_status: "Email not configured" });
    out.push({ channel: "email", status: "skipped", detail: "Email not configured" });
  } else {
    const r = await sendEmail(email, mail.subject, mail.text);
    rows.push({ ...base, channel: "email", to_address: email, subject: mail.subject, body: mail.text, status: r.ok ? "sent" : "failed", provider_status: r.status });
    out.push({ channel: "email", status: r.ok ? "sent" : "failed", detail: r.status });
  }
  await record(rows);
  return out;
}
