"use client";
// Status page after submission: reference number, status steps, ACC information requests
// and a reply box.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Badge, Button, Card, ErrorBox, PageHeader, Textarea } from "@/components/ui";
import { STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";
import { api } from "@/lib/fetcher";

type Event = { id: string; event_type: string; payload_json: { note?: string | null; text?: string; to?: string }; created_at: string };

const STEPS: ComplaintStatus[] = ["submitted", "under_review", "resolved"];

export default function ComplaintStatusView({ complaint, events, caseId }: { complaint: { id: string; reference_number: string; status: ComplaintStatus; submitted_at: string; category: string | null }; events: Event[]; caseId: string }) {
  const router = useRouter();
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const requests = events.filter((e) => e.event_type === "info_request");
  const lastRequest = requests.at(-1);

  async function sendReply() {
    setSending(true);
    setError(null);
    try {
      await api(`/api/complaints/${complaint.id}/reply`, { method: "POST", json: { text: reply } });
      setReply("");
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const reached = (s: ComplaintStatus) => {
    const order = ["submitted", "under_review", "info_requested", "advocate_notified", "resolved", "referred", "closed"];
    if (s === "resolved") return ["resolved", "referred", "closed"].includes(complaint.status);
    return order.indexOf(complaint.status) >= order.indexOf(s);
  };

  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <PageHeader title="Your complaint" subtitle={<Link href={`/cases/${caseId}`} className="text-brand underline">← Back to my case</Link>} />
      <Card>
        <p className="text-xs uppercase tracking-wide text-muted">Reference number</p>
        <p className="font-mono text-2xl font-semibold">{complaint.reference_number}</p>
        <p className="mt-1 text-sm text-muted">Submitted {new Date(complaint.submitted_at).toLocaleDateString("en-KE")} · {complaint.category}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
          <Badge tone="brand">{STATUS_LABELS[complaint.status]}</Badge>
          <Link href={`/cases/${caseId}/complaint/print`} className="text-sm text-brand underline">Print / Save as PDF</Link>
        </div>
        <ol className="mt-5 grid grid-cols-3 gap-2 text-center text-xs">
          {STEPS.map((s) => (
            <li key={s} className={clsx("rounded-md border px-2 py-2", reached(s) ? "border-brand bg-brand-soft text-brand" : "border-line text-muted")}>
              {s === "resolved" ? "Outcome" : STATUS_LABELS[s]}
            </li>
          ))}
        </ol>
      </Card>

      {complaint.status === "info_requested" && lastRequest && (
        <Card className="space-y-3 border-accent/40">
          <p className="font-medium">The ACC has asked for more information</p>
          <p className="rounded-md bg-paper p-3 text-sm">{lastRequest.payload_json.note}</p>
          <Textarea value={reply} onChange={(e) => setReply(e.target.value)} placeholder="Your reply" />
          {error && <ErrorBox message={error} />}
          <Button onClick={sendReply} disabled={sending || reply.trim().length < 2}>{sending ? "Sending…" : "Send reply"}</Button>
        </Card>
      )}

      <Card>
        <p className="font-medium">History</p>
        <ul className="mt-2 space-y-2 text-sm">
          {events.map((e) => (
            <li key={e.id} className="border-l-2 border-line pl-3">
              <span className="text-xs text-muted">{new Date(e.created_at).toLocaleString("en-KE")}</span>
              <p>
                {e.event_type === "status_change" && <>Status changed to <strong>{STATUS_LABELS[e.payload_json.to as ComplaintStatus] ?? e.payload_json.to}</strong></>}
                {e.event_type === "info_request" && <>ACC requested information: {e.payload_json.note}</>}
                {e.event_type === "complainant_reply" && <>You replied: {e.payload_json.text}</>}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}
