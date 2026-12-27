"use client";
// Staff messages for one complaint.
//   To the complainant: an information request (changes the status) or a plain message. Both
//   appear on their complaint page and go by SMS.
//   To the advocate: SMS and email, optionally with a secure reply link.
// Every send shows what happened on each channel, and the history below keeps it.
import { useState } from "react";
import clsx from "clsx";
import { Mail, MessageSquare, MonitorSmartphone } from "lucide-react";
import { Button, Card, Input, Label, Textarea } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/fetcher";
import LetterDesk, { type LetterRow } from "./LetterDesk";
import type { Fact } from "@/lib/staff/ledger";
import { advocateSms, complainantSms, smsSegments } from "@/lib/notify/compose";

export type OutboundRow = {
  id: string;
  batch_id: string;
  recipient: "complainant" | "advocate";
  channel: "dashboard" | "sms" | "email";
  to_address: string | null;
  subject: string | null;
  body: string;
  status: "sent" | "failed" | "skipped";
  provider_status: string | null;
  created_by: string | null;
  created_at: string;
};
type Delivery = { channel: OutboundRow["channel"]; status: OutboundRow["status"]; detail: string };
type Event = { id: string; event_type: string; payload_json: Record<string, unknown>; created_at: string };

const CHANNEL = {
  dashboard: { icon: MonitorSmartphone, label: "Complaint page" },
  sms: { icon: MessageSquare, label: "SMS" },
  email: { icon: Mail, label: "Email" },
} as const;

function StatusPill({ status, detail }: { status: OutboundRow["status"]; detail?: string | null }) {
  return (
    <span
      title={detail ?? undefined}
      className={clsx(
        "rounded-full px-2 py-0.5 text-[11px] font-medium",
        status === "sent" && "bg-brand-soft text-brand",
        status === "failed" && "bg-danger-soft text-danger",
        status === "skipped" && "bg-paper text-muted ring-1 ring-line",
      )}
    >
      {status === "sent" ? "Sent" : status === "failed" ? "Failed" : "Not sent"}
      {detail && status !== "sent" ? `: ${detail}` : ""}
    </span>
  );
}

function SmsMeter({ text }: { text: string }) {
  const m = smsSegments(text);
  return (
    <p className="text-xs text-muted tabular">
      SMS preview: {m.chars} characters · {m.segments} {m.segments === 1 ? "part" : "parts"} ({m.encoding})
    </p>
  );
}

export default function MessagesPanel(props: {
  complaintId: string;
  startWith: "complainant" | "advocate";
  isSupervisor: boolean;
  letters: LetterRow[];
  ledger: Fact[];
  hasReply: boolean;
  canSend: boolean;
  canRequest: boolean;
  canLink: boolean;
  hasAccount: boolean;
  advocateName: string | null;
  advocateContact: { phone?: string | null; email?: string | null } | null;
  events: Event[];
  outbound: OutboundRow[];
  templates: string[];
  busy: boolean;
  run: (fn: () => Promise<unknown>) => void;
}) {
  const toast = useToast();
  const [to, setTo] = useState<"complainant" | "advocate">(props.startWith);
  const [kind, setKind] = useState<"request" | "message">(props.canRequest ? "request" : "message");
  const [text, setText] = useState("");
  const [advText, setAdvText] = useState("");
  const [phone, setPhone] = useState(props.advocateContact?.phone ?? "");
  const [email, setEmail] = useState(props.advocateContact?.email ?? "");
  const [withLink, setWithLink] = useState(props.canLink);
  const [ready, setReady] = useState<{ ok: boolean; reason: string | null }>({ ok: false, reason: null });
  const [last, setLast] = useState<Delivery[] | null>(null);

  function report(d: Delivery[] | undefined) {
    setLast(d ?? []);
    const failed = (d ?? []).filter((x) => x.status === "failed").length;
    toast(failed ? "Sent, but a channel failed. See details." : "Message sent", failed ? "error" : "success");
  }

  function sendComplainant() {
    props.run(async () => {
      const res =
        kind === "request"
          ? await api<{ deliveries?: Delivery[] }>(`/api/complaints/${props.complaintId}/status`, { method: "PATCH", json: { to: "info_requested", note: text }, wait: "Sending" })
          : await api<{ deliveries?: Delivery[] }>(`/api/complaints/${props.complaintId}/messages`, { method: "POST", json: { recipient: "complainant", body: text }, wait: "Sending" });
      setText("");
      report(res.deliveries);
    });
  }

  function sendAdvocate() {
    props.run(async () => {
      const res = await api<{ deliveries?: Delivery[] }>(`/api/complaints/${props.complaintId}/messages`, {
        method: "POST",
        json: { recipient: "advocate", body: advText, phone: phone || null, email: email || null, include_reply_link: withLink && props.canLink, ...(ready.reason ? { override_reason: ready.reason } : {}) },
        wait: "Sending",
      });
      setAdvText("");
      report(res.deliveries);
    });
  }

  // Group the history by send (one batch = one message on several channels), newest first.
  const batches = new Map<string, OutboundRow[]>();
  for (const r of props.outbound) batches.set(r.batch_id, [...(batches.get(r.batch_id) ?? []), r]);

  const sampleRef = "ACC-2026-000000";
  const tab = (id: typeof to, label: string) => (
    <button
      role="tab"
      aria-selected={to === id}
      onClick={() => {
        setTo(id);
        setLast(null);
      }}
      className={clsx("-mb-px border-b-2 px-1 pb-2 text-sm", to === id ? "border-brand font-semibold text-ink" : "border-transparent text-muted hover:text-ink")}
    >
      {label}
    </button>
  );

  return (
    <div className="space-y-4">
      {!props.canSend && <p className="rounded-lg bg-paper px-4 py-3 text-sm ring-1 ring-line">Only the assigned officer or a supervisor can send messages on this complaint.</p>}
      <Card className={clsx("space-y-4", !props.canSend && "hidden")}>
        <div role="tablist" className="flex gap-6 border-b border-line">
          {tab("complainant", "To the complainant")}
          {tab("advocate", "To the advocate")}
        </div>

        {to === "complainant" ? (
          <div className="space-y-3">
            <p className="text-sm text-muted">
              {props.hasAccount ? "Shown on their complaint page and sent by SMS." : "This complainant has no HakiLens account: sent by SMS to the number in the file."}
            </p>
            <div className="flex flex-wrap gap-2 text-sm">
              <label className={clsx("flex items-center gap-2 rounded-lg px-3 py-2 ring-1", kind === "request" ? "bg-brand-soft ring-brand/40" : "ring-line", !props.canRequest && "opacity-50")}>
                <input type="radio" name="kind" className="accent-brand" checked={kind === "request"} disabled={!props.canRequest} onChange={() => setKind("request")} />
                Request information <span className="text-xs text-muted">(status → Information requested)</span>
              </label>
              <label className={clsx("flex items-center gap-2 rounded-lg px-3 py-2 ring-1", kind === "message" ? "bg-brand-soft ring-brand/40" : "ring-line")}>
                <input type="radio" name="kind" className="accent-brand" checked={kind === "message"} onChange={() => setKind("message")} />
                Send an update <span className="text-xs text-muted">(status unchanged)</span>
              </label>
            </div>
            {kind === "request" && (
              <div className="flex flex-wrap gap-1.5">
                {props.templates.map((t) => (
                  <button key={t} onClick={() => setText(t)} className="rounded-full border border-line px-3 py-1 text-xs hover:border-brand">
                    {t.slice(0, 48)}…
                  </button>
                ))}
              </div>
            )}
            <div>
              <Label htmlFor="msg-c">Message</Label>
              <Textarea id="msg-c" rows={4} maxLength={1000} value={text} onChange={(e) => setText(e.target.value)} />
            </div>
            {text.trim() && (
              <div className="rounded-lg bg-paper p-3 text-xs ring-1 ring-line">
                <p className="mb-1 font-medium text-ink">The text they will receive</p>
                <p className="whitespace-pre-wrap text-ink">{complainantSms(text, sampleRef, { lang: "en", hasAccount: props.hasAccount, isRequest: kind === "request" })}</p>
                <SmsMeter text={complainantSms(text, sampleRef, { lang: "en", hasAccount: props.hasAccount, isRequest: kind === "request" })} />
              </div>
            )}
            <div className="flex justify-end">
              <Button disabled={props.busy || text.trim().length < 2} onClick={sendComplainant}>
                {kind === "request" ? "Send request" : "Send update"}
              </Button>
            </div>
          </div>
        ) : (
          <div className="space-y-3">
            <p className="text-sm text-muted">Sent to {props.advocateName ?? "the advocate"} by SMS and email. Their contacts are saved on this complaint for next time.</p>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="adv-phone" hint="Kenyan mobile, e.g. 0712 345 678">Advocate&rsquo;s mobile</Label>
                <Input id="adv-phone" inputMode="tel" value={phone} onChange={(e) => setPhone(e.target.value)} />
              </div>
              <div>
                <Label htmlFor="adv-email">Advocate&rsquo;s email</Label>
                <Input id="adv-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} />
              </div>
            </div>
            <LetterDesk
              complaintId={props.complaintId}
              text={advText}
              setText={setAdvText}
              isSupervisor={props.isSupervisor}
              letters={props.letters}
              ledger={props.ledger}
              hasReply={props.hasReply}
              onReady={(ok, reason) => setReady((r) => (r.ok === ok && r.reason === reason ? r : { ok, reason }))}
            />
            <label className={clsx("flex items-start gap-2 text-sm", !props.canLink && "opacity-50")}>
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={withLink && props.canLink} disabled={!props.canLink} onChange={(e) => setWithLink(e.target.checked)} />
              <span>
                Include a secure link to read the complaint and respond <span className="text-xs text-muted">(any earlier link is withdrawn)</span>
              </span>
            </label>
            {advText.trim() && (
              <div className="rounded-lg bg-paper p-3 text-xs ring-1 ring-line">
                <p className="mb-1 font-medium text-ink">SMS preview</p>
                <p className="whitespace-pre-wrap text-ink">{advocateSms(advText, sampleRef, withLink && props.canLink ? "https://…/reply/…" : null)}</p>
                <SmsMeter text={advocateSms(advText, sampleRef, withLink && props.canLink ? "https://acc-data-science-hackathon.vercel.app/reply/xxxxxxxxxxxxxxxxxxxxxxxx" : null)} />
                <p className="mt-1 text-muted">The email carries the full message{withLink && props.canLink ? ", the link and the date to respond by" : ""}.</p>
              </div>
            )}
            <div className="flex justify-end">
              <Button disabled={props.busy || !ready.ok || advText.trim().length < 2 || (!phone.trim() && !email.trim())} onClick={sendAdvocate}>
                Send to advocate
              </Button>
            </div>
          </div>
        )}

        {last && (
          <div role="status" className="rounded-lg bg-paper p-3 text-sm ring-1 ring-line">
            <p className="mb-2 font-medium">Delivery</p>
            <ul className="space-y-1">
              {last.map((d) => {
                const C = CHANNEL[d.channel];
                return (
                  <li key={d.channel} className="flex flex-wrap items-center gap-2">
                    <C.icon className="h-4 w-4 text-muted" aria-hidden /> {C.label} <StatusPill status={d.status} detail={d.detail} />
                  </li>
                );
              })}
            </ul>
          </div>
        )}
      </Card>

      <Card className="space-y-3">
        <h3 className="font-serif text-lg font-semibold">Message history</h3>
        {batches.size === 0 && props.events.length === 0 && <p className="text-sm text-muted">No messages yet.</p>}
        <ul className="space-y-2 text-sm">
          {[...batches.values()].map((rows) => {
            const first = rows[0];
            const shown = rows.find((r) => r.channel === "email") ?? rows.find((r) => r.channel === "dashboard") ?? first;
            return (
              <li key={first.batch_id} className="rounded-lg bg-paper p-3">
                <p className="text-xs text-muted">
                  To the {first.recipient} · {new Date(first.created_at).toLocaleString("en-KE")}
                </p>
                <p className="mt-1 line-clamp-4 whitespace-pre-wrap">{shown.body}</p>
                <div className="mt-2 flex flex-wrap gap-2">
                  {rows.map((r) => {
                    const C = CHANNEL[r.channel];
                    return (
                      <span key={r.id} className="inline-flex items-center gap-1 text-xs">
                        <C.icon className="h-3.5 w-3.5 text-muted" aria-hidden /> <StatusPill status={r.status} detail={r.status === "sent" ? null : r.provider_status} />
                      </span>
                    );
                  })}
                </div>
              </li>
            );
          })}
          {props.events.map((e) => (
            <li key={e.id} className={clsx("rounded-lg p-3", e.event_type === "complainant_reply" ? "bg-brand-soft" : "bg-paper")}>
              <p className="text-xs text-muted">
                {e.event_type === "complainant_reply" ? "Complainant replied" : "Information request (complaint page)"} · {new Date(e.created_at).toLocaleString("en-KE")}
              </p>
              <p className="mt-1">{String(e.payload_json.note ?? e.payload_json.text ?? "")}</p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
