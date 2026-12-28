// The fact ledger: everything on a complaint's file as numbered facts, each tagged with who said
// it. The case brief may only cite these, and the letter checker looks every value up here.
// Built by code from the record; no AI.
import type { ComplaintPack } from "@/lib/ai/schemas";
import { nairobiDay } from "@/lib/config/acc";
import { amounts, dates } from "./values";

/** document = read from a paper and confirmed by an officer (the evidence desk). acc = the ACC's own record. */
export type Author = "complainant" | "advocate" | "officer" | "document" | "acc";
export type Fact = { id: string; who: Author; date: string | null; text: string; kind: "claim" | "issue" | "outcome" | "reply" | "message" | "note" | "document" | "record"; /** The same event told again (a timeline entry behind a line of the complaint). */ also?: boolean };

export const AUTHOR_LABEL: Record<Author, string> = {
  complainant: "Complainant says",
  advocate: "Advocate says",
  officer: "Officer's note",
  document: "Document on file",
  acc: "ACC record",
};

export type CaseFile = {
  reference: string;
  category: string | null;
  status: string;
  received: string | null; // YYYY-MM-DD
  due: string | null;
  respondBy: string | null;
  pack: Pick<ComplaintPack, "chronology" | "issues_raised" | "documents_list" | "outcome_sought" | "missing_information"> &
    Partial<Pick<ComplaintPack, "advocate_details" | "complainant_details" | "case_type">>;
  milestones: { id?: string; occurred_on: string; raw_text: string; advocate_advice_text: string | null }[];
  replies: { responder_name: string; response_text: string; submitted_at: string }[];
  events: { event_type: string; payload_json: Record<string, unknown>; created_at: string }[];
  /** Papers an officer confirmed on the evidence desk. */
  documents: { label: string; date: string | null; amount: number | null; payer: string | null; payee: string | null; ref: string | null }[];
  staff: string[];
};

const day = (iso: string | null | undefined) => (iso ? nairobiDay(iso) : null);
/** Split long free text into sentences so each fact is small enough to check. */
export function splitText(t: string): string[] {
  return t.replace(/\r/g, "").split(/\n+|(?<!\b(?:Mr|Mrs|Ms|Dr|No|Adv|Hon|Ksh|KSh|Kshs|Sh|[A-Z]))(?<=[.!?])\s+(?=[A-Z(\d])/).map((s) => s.trim()).filter((s) => s.length > 2);
}

export function buildLedger(f: CaseFile): Fact[] {
  const out: Omit<Fact, "id">[] = [];
  const seen = new Set<string>();
  const add = (x: Omit<Fact, "id">) => {
    const key = `${x.who}|${x.text.toLowerCase().replace(/\W+/g, " ").trim()}`;
    if (!x.text.trim() || seen.has(key)) return;
    seen.add(key);
    out.push(x);
  };
  for (const c of f.pack.chronology ?? []) add({ who: "complainant", kind: "claim", date: /^\d{4}-\d{2}/.test(c.date) ? c.date : null, text: c.fact });
  const told = new Set((f.pack.chronology ?? []).map((c) => c.milestone_id).filter(Boolean));
  for (const m of f.milestones) {
    add({ who: "complainant", kind: "claim", date: day(m.occurred_on), text: m.raw_text, ...(m.id && told.has(m.id) ? { also: true } : {}) });
    // What the advocate is reported to have said is still the complainant's word.
    if (m.advocate_advice_text) add({ who: "complainant", kind: "claim", date: day(m.occurred_on), text: `The advocate is reported to have said: ${m.advocate_advice_text}` });
  }
  for (const i of f.pack.issues_raised ?? []) add({ who: "complainant", kind: "issue", date: null, text: i });
  if (f.pack.outcome_sought) add({ who: "complainant", kind: "outcome", date: null, text: f.pack.outcome_sought });
  for (const r of f.replies) for (const s of splitText(r.response_text)) add({ who: "advocate", kind: "reply", date: day(r.submitted_at), text: s });
  for (const e of f.events) {
    const p = e.payload_json as Record<string, string | null>;
    if (e.event_type === "complainant_reply" && p.text) for (const s of splitText(p.text)) add({ who: "complainant", kind: "message", date: day(e.created_at), text: s });
    if (e.event_type === "note" && p.text) add({ who: "officer", kind: "note", date: day(e.created_at), text: p.text });
    if (e.event_type === "info_request" && p.note) add({ who: "acc", kind: "record", date: day(e.created_at), text: `The ACC asked the complainant: ${p.note}` });
  }
  for (const d of f.documents)
    add({ who: "document", kind: "document", date: d.date, text: [d.label, d.amount != null ? `for KSh ${d.amount.toLocaleString("en-KE")}` : null, d.payer && `from ${d.payer}`, d.payee && `to ${d.payee}`, d.ref && `(ref ${d.ref})`].filter(Boolean).join(" ") });
  for (const r of f.replies) add({ who: "acc", kind: "record", date: day(r.submitted_at), text: `The ACC received the reply from ${r.responder_name}.` });
  if (f.received) add({ who: "acc", kind: "record", date: f.received, text: `The ACC received complaint ${f.reference}.` });
  if (f.respondBy) add({ who: "acc", kind: "record", date: f.respondBy, text: "The advocate's reply is due on this date." });
  if (f.due) add({ who: "acc", kind: "record", date: f.due, text: "The ACC's own due date for this complaint." });
  return out.map((x, i) => ({ ...x, id: `F${i + 1}` }));
}

/** Every amount and date in a fact, including the fact's own date. */
export const factAmounts = (f: Fact) => amounts(f.text).map((a) => a.value);
export const factDates = (f: Fact) => [...(f.date ? [f.date] : []), ...dates(f.text).map((d) => d.value)];

/** The largest sum the complainant mentions: used by office rules such as "over KSh 500,000". */
export function claimedAmount(pack: Partial<ComplaintPack> | null | undefined): number {
  const t = [...(pack?.chronology ?? []).map((c) => c.fact), ...(pack?.issues_raised ?? []), pack?.outcome_sought ?? ""].join("\n");
  return amounts(t).reduce((m, a) => Math.max(m, a.value), 0);
}
