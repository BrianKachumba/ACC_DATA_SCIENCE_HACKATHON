// Server side of the advocate's right of reply: find a link by its token (service role) and the
// part of the complaint the advocate may read. SERVER ONLY.
import "server-only";
import { createAdminClient } from "@/lib/db/admin";
import { nairobiDay } from "@/lib/config/acc";
import type { ComplaintPack } from "@/lib/ai/schemas";
import { hashReplyToken, looksLikeReplyToken } from "./token";
import { linkState, type LinkState } from "./state";

export type ReplyLink = {
  id: string;
  complaint_id: string;
  advocate_name: string | null;
  advocate_lsk: string | null;
  respond_by: string;
  expires_at: string;
  revoked_at: string | null;
  first_opened_at: string | null;
  created_at: string;
};

/** What the advocate sees: the allegations, without the complainant's phone, email or ID. */
export type ComplaintForAdvocate = {
  reference: string;
  received: string | null;
  category: string;
  complainantName: string | null;
  complainantCounty: string | null;
  advocate: { name: string | null; lsk: string | null; firm: string | null };
  caseType: string | null;
  issues: string[];
  chronology: { date: string; fact: string }[];
  documents: string[];
  outcomeSought: string;
};

export async function findReplyLink(token: string): Promise<{ link: ReplyLink; state: LinkState } | null> {
  if (!looksLikeReplyToken(token)) return null;
  const db = createAdminClient();
  const { data } = await db.from("advocate_reply_links").select("*").eq("token_hash", hashReplyToken(token)).maybeSingle();
  if (!data) return null;
  const link = data as ReplyLink;
  const { count } = await db.from("advocate_responses").select("id", { count: "exact", head: true }).eq("link_id", link.id);
  return { link, state: linkState(link, (count ?? 0) > 0) };
}

export async function complaintForAdvocate(complaintId: string): Promise<ComplaintForAdvocate | null> {
  const { data } = await createAdminClient()
    .from("complaints")
    .select("reference_number, category, status, submitted_at, received_at, structured_json")
    .eq("id", complaintId)
    .maybeSingle();
  if (!data) return null;
  const c = data as { reference_number: string; category: string | null; status: string; submitted_at: string | null; received_at: string | null; structured_json: ComplaintPack };
  if (c.status === "draft") return null;
  const p = c.structured_json;
  return {
    reference: c.reference_number,
    received: c.received_at || c.submitted_at ? nairobiDay((c.received_at ?? c.submitted_at)!) : null,
    category: c.category ?? p.suggested_category,
    complainantName: p.complainant_details?.name ?? null,
    complainantCounty: p.complainant_details?.county ?? null,
    advocate: { name: p.advocate_details?.name ?? null, lsk: p.advocate_details?.lsk_number ?? null, firm: p.advocate_details?.firm ?? null },
    caseType: p.case_type ?? null,
    issues: p.issues_raised ?? [],
    chronology: (p.chronology ?? []).map((x) => ({ date: x.date, fact: x.fact })),
    documents: p.documents_list ?? [],
    outcomeSought: p.outcome_sought ?? "",
  };
}

export async function auditAnonymous(action: string, complaintId: string) {
  await createAdminClient().from("audit_log").insert({ actor_id: null, action, object_type: "complaint", object_id: complaintId } as never);
}
