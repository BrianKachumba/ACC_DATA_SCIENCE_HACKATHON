"use client";
// Status page after submission: reference number, status steps, ACC information requests
// and a reply box.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { CheckCircle2, Copy, Printer } from "lucide-react";
import { Badge, Breadcrumbs, Button, Card, ErrorBox, PageHeader, Textarea } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { receiptCode } from "@/lib/receipt";
import { STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";
import { api } from "@/lib/fetcher";

type Event = { id: string; event_type: string; payload_json: { note?: string | null; text?: string; to?: string }; created_at: string };

const STEPS: ComplaintStatus[] = ["submitted", "under_review", "resolved"];

export default function ComplaintStatusView({
  complaint,
  events,
  caseId,
  caseTitle = "My case",
  justSubmitted = false,
}: {
  complaint: { id: string; reference_number: string; status: ComplaintStatus; submitted_at: string; category: string | null; receipt_hash?: string | null };
  events: Event[];
  caseId: string;
  caseTitle?: string;
  justSubmitted?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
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
      toast("Reply sent to the ACC");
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
      <Breadcrumbs items={[{ label: "My cases", href: "/cases" }, { label: caseTitle, href: `/cases/${caseId}` }, { label: "Complaint" }]} />
      {justSubmitted && complaint.status === "submitted" ? (
        <SubmittedPanel reference={complaint.reference_number} receipt={receiptCode(complaint.receipt_hash)} caseId={caseId} onCopied={() => toast("Reference number copied")} />
      ) : (
        <PageHeader title="Your complaint" />
      )}
      <Card>
        {justSubmitted ? (
          <p className="font-serif text-lg font-semibold">Status</p>
        ) : (
          <>
            <p className="text-xs uppercase tracking-wide text-muted">Reference number</p>
            <p className="font-mono text-2xl font-semibold">{complaint.reference_number}</p>
            {receiptCode(complaint.receipt_hash) && (
              <p className="mt-1 text-xs text-muted">
                Receipt code <span className="font-mono text-ink">{receiptCode(complaint.receipt_hash)}</span> ·{" "}
                <Link href={`/verify?ref=${encodeURIComponent(complaint.reference_number)}&code=${encodeURIComponent(receiptCode(complaint.receipt_hash)!)}`} className="text-brand underline">
                  check it
                </Link>
              </p>
            )}
          </>
        )}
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
                {e.event_type === "acc_message" && <>Message from the ACC: {e.payload_json.note}</>}
                {e.event_type === "complainant_reply" && <>You replied: {e.payload_json.text}</>}
              </p>
            </li>
          ))}
        </ul>
      </Card>
    </div>
  );
}

/** Confirmation after submitting (GOV.UK confirmation-page pattern): the reference number up
 *  front, what happens next, and a way to keep a copy. */
function SubmittedPanel({ reference, receipt, caseId, onCopied }: { reference: string; receipt: string | null; caseId: string; onCopied: () => void }) {
  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      onCopied();
    } catch {
      /* clipboard not available: the number is on screen */
    }
  }
  return (
    <div className="space-y-4">
      <div className="animate-fade-in rounded-2xl bg-brand px-6 py-8 text-center text-on-brand">
        <CheckCircle2 className="mx-auto h-10 w-10" aria-hidden />
        <h1 className="mt-3 font-serif text-2xl font-semibold sm:text-3xl">Complaint submitted</h1>
        <p className="mt-4 text-sm opacity-90">Your reference number</p>
        <p className="mt-1 font-mono text-2xl font-semibold tracking-wide sm:text-3xl">{reference}</p>
        <div className="mt-5 flex flex-wrap justify-center gap-2">
          <button onClick={copy} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-on-brand/15 px-4 text-sm font-medium ring-1 ring-on-brand/40 hover:bg-on-brand/25">
            <Copy className="h-4 w-4" aria-hidden /> Copy number
          </button>
          <Link href={`/cases/${caseId}/complaint/print`} className="inline-flex min-h-10 items-center gap-2 rounded-lg bg-on-brand/15 px-4 text-sm font-medium ring-1 ring-on-brand/40 hover:bg-on-brand/25">
            <Printer className="h-4 w-4" aria-hidden /> Print or save as PDF
          </Link>
        </div>
      </div>
      <Card>
        <h2 className="font-serif text-lg font-semibold">What happens next</h2>
        <ol className="mt-3 space-y-3 text-sm">
          {[
            ["ACC staff review your complaint", "They check it is a matter the Commission handles."],
            ["They may ask you for more information", "If they do, the request appears on this page and you can reply here."],
            ["Your advocate is usually given a chance to respond", "This is a normal part of the process."],
            ["You are told the outcome", "The status on this page changes as your complaint moves forward."],
          ].map(([title, detail], i) => (
            <li key={title} className="flex gap-3">
              <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-brand-soft text-xs font-semibold text-brand tabular">{i + 1}</span>
              <span>
                <span className="font-medium text-ink">{title}</span>
                <span className="block text-muted">{detail}</span>
              </span>
            </li>
          ))}
        </ol>
        <p className="mt-4 rounded-lg bg-paper p-3 text-sm text-muted">Keep your reference number. Quote it if you contact the ACC about this complaint.</p>
        {receipt && <ReceiptBox reference={reference} receipt={receipt} />}
      </Card>
    </div>
  );
}

/** The complainant's receipt: proof of exactly what they filed, checkable by anyone at /verify. */
function ReceiptBox({ reference, receipt }: { reference: string; receipt: string }) {
  return (
    <div className="mt-3 rounded-lg p-3 text-sm ring-1 ring-brand/30">
      <p className="font-medium text-ink">Your receipt code</p>
      <p className="mt-1 font-mono text-lg tracking-wider text-ink">{receipt}</p>
      <p className="mt-1 text-muted">
        A fingerprint of exactly what you filed. Anyone can use it to check that your complaint has not been changed since you sent it.{" "}
        <Link href={`/verify?ref=${encodeURIComponent(reference)}&code=${encodeURIComponent(receipt)}`} className="text-brand underline">
          Check it now
        </Link>
      </p>
    </div>
  );
}
