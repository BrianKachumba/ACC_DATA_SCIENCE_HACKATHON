"use client";
// Status page after submission: where the complaint has got to, the receipt, ACC information
// requests and a reply box. In English and Kiswahili.
import { useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/use-router";
import clsx from "clsx";
import { CheckCircle2, Copy, Printer } from "lucide-react";
import { Breadcrumbs, Button, Card, ErrorBox, Textarea } from "@/components/ui";
import { useLang, useT } from "@/components/LangProvider";
import { useToast } from "@/components/Toast";
import { receiptCode } from "@/lib/receipt";
import type { ComplaintStatus } from "@/lib/workflow/status";
import type { MessageKey } from "@/lib/i18n";
import { api } from "@/lib/fetcher";

type Event = { id: string; event_type: string; payload_json: { note?: string | null; text?: string; to?: string }; created_at: string };

export default function ComplaintStatusView({
  complaint,
  events,
  caseId,
  caseTitle,
  justSubmitted = false,
}: {
  complaint: { id: string; reference_number: string; status: ComplaintStatus; submitted_at: string; due_date?: string | null; category: string | null; receipt_hash?: string | null };
  events: Event[];
  caseId: string;
  caseTitle?: string;
  justSubmitted?: boolean;
}) {
  const router = useRouter();
  const toast = useToast();
  const t = useT();
  const day = useDay();
  const [reply, setReply] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const lastRequest = events.filter((e) => e.event_type === "info_request").at(-1);
  const receipt = receiptCode(complaint.receipt_hash);
  const status = (s: string) => t(`status.${s}` as MessageKey);

  async function sendReply() {
    setSending(true);
    setError(null);
    try {
      await api(`/api/complaints/${complaint.id}/reply`, { method: "POST", json: { text: reply }, wait: t("wait.send") });
      setReply("");
      toast(t("st.replySent"));
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const fresh = justSubmitted && complaint.status === "submitted";
  return (
    <div className="mx-auto max-w-2xl space-y-5">
      <Breadcrumbs items={[{ label: t("nav.myCases"), href: "/cases" }, { label: caseTitle ?? t("st.case"), href: `/cases/${caseId}` }, { label: t("st.complaint") }]} />
      {fresh ? (
        <SubmittedPanel reference={complaint.reference_number} caseId={caseId} onCopied={() => toast(t("st.copied"))} />
      ) : (
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-2">
          <div>
            <h1 className="font-serif text-3xl font-semibold tracking-tight">{t("st.title")}</h1>
            <p className="mt-1 text-lg font-semibold">{complaint.reference_number}</p>
            {complaint.category && <p className="text-sm text-muted">{complaint.category}</p>}
          </div>
          <Link href={`/cases/${caseId}/complaint/print`} className="inline-flex min-h-10 items-center gap-2 text-sm font-semibold text-brand underline underline-offset-2">
            <Printer className="h-4 w-4" aria-hidden /> {t("st.print")}
          </Link>
        </div>
      )}

      {complaint.status === "info_requested" && lastRequest && (
        <Card className="space-y-3 !ring-2 !ring-warn">
          <h2 className="font-serif text-xl font-semibold">{t("st.asked")}</h2>
          <p className="rounded-lg bg-warn-soft p-3">{lastRequest.payload_json.note}</p>
          <Textarea aria-label={t("st.yourReply")} value={reply} onChange={(e) => setReply(e.target.value)} placeholder={t("st.yourReply")} />
          {error && <ErrorBox message={error} />}
          <Button onClick={sendReply} disabled={sending || reply.trim().length < 2} busy={sending}>{sending ? t("wait.send") : t("st.sendReply")}</Button>
        </Card>
      )}

      <Card>
        <Progress complaint={complaint} events={events} />
      </Card>

      {receipt && (
        <section className="rounded-2xl bg-brand px-5 py-4 text-on-brand sm:px-6">
          <h2 className="font-semibold">{t("st.receipt")}</h2>
          <p className="mt-1 whitespace-nowrap text-xl font-semibold tracking-wide sm:text-2xl sm:tracking-wider">{receipt}</p>
          <p className="mt-1.5 max-w-lg text-sm">{t("st.receiptText")}</p>
          <Link href={`/verify?ref=${encodeURIComponent(complaint.reference_number)}&code=${encodeURIComponent(receipt)}`} className="mt-1 inline-flex min-h-10 items-center font-semibold underline underline-offset-4">
            {t("st.checkReceipt")}
          </Link>
        </section>
      )}

      {fresh && <NextSteps />}

      {events.length > 0 && (
        <Card>
          <h2 className="font-serif text-xl font-semibold">{t("st.history")}</h2>
          <ul className="mt-3 divide-y divide-line">
            {events.map((e) => (
              <li key={e.id} className="py-2.5 first:pt-0 last:pb-0">
                <span className="text-sm text-muted">{day(e.created_at)}</span>
                <p>
                  {e.event_type === "status_change" && <>{t("st.changedTo")} <strong className="font-semibold">{status(e.payload_json.to ?? "")}</strong></>}
                  {e.event_type === "info_request" && <>{t("st.askedFor")} {e.payload_json.note}</>}
                  {e.event_type === "acc_message" && <>{t("st.message")} {e.payload_json.note}</>}
                  {e.event_type === "complainant_reply" && <>{t("st.youReplied")} {e.payload_json.text}</>}
                </p>
              </li>
            ))}
          </ul>
        </Card>
      )}
      <p className="text-sm text-muted">{t("st.allegation")}</p>
    </div>
  );
}

/** Dates in the person's language. */
function useDay() {
  const sw = useLang() === "sw";
  return (iso: string) => new Date(iso).toLocaleDateString(sw ? "sw-KE" : "en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
}

/** The road the complaint is on: filled circles are done, the bold one is where it is now. */
function Progress({ complaint: c, events }: { complaint: { status: ComplaintStatus; submitted_at: string; due_date?: string | null }; events: Event[] }) {
  const t = useT();
  const day = useDay();
  const when = (...to: string[]) => events.find((e) => e.event_type === "status_change" && to.includes(e.payload_json.to ?? ""))?.created_at;
  const ended = ["resolved", "referred", "closed"].includes(c.status);
  const asked = when("advocate_notified");
  const steps = [
    { label: t("st.step.received"), at: c.submitted_at, done: true },
    { label: t("st.step.review"), at: when("under_review"), done: c.status !== "submitted" },
    { label: t("st.step.advocate"), at: asked, done: !!asked },
    { label: ended ? t(`status.${c.status}` as MessageKey) : t("st.step.outcome"), at: when("resolved", "referred", "closed"), done: ended },
  ];
  const now = steps.findLastIndex((s) => s.done);
  return (
    <ol>
      {steps.map((s, i) => (
        <li key={s.label} aria-current={i === now ? "step" : undefined} className="flex gap-3.5">
          <span aria-hidden className="flex flex-col items-center pt-1">
            <span className={clsx("h-4 w-4 rounded-full border-[3px]", s.done ? "border-brand bg-brand" : "border-line bg-card")} />
            {i < steps.length - 1 && <span className={clsx("w-[3px] flex-1", i < now ? "bg-brand" : "bg-line")} />}
          </span>
          <span className={i < steps.length - 1 ? "pb-5" : ""}>
            <span className={clsx("block", i === now ? "font-bold" : s.done ? "font-medium" : "text-muted")}>{s.label}</span>
            <span className="text-sm text-muted">{s.at ? day(s.at) : i === 3 && c.due_date ? `${t("st.dueBy")} ${day(c.due_date)}` : s.done ? "" : t("st.notYet")}</span>
          </span>
        </li>
      ))}
    </ol>
  );
}

/** Confirmation after submitting (GOV.UK confirmation-page pattern): the reference number up
 *  front, and a way to keep a copy. */
function SubmittedPanel({ reference, caseId, onCopied }: { reference: string; caseId: string; onCopied: () => void }) {
  const t = useT();
  async function copy() {
    try {
      await navigator.clipboard.writeText(reference);
      onCopied();
    } catch {
      /* clipboard not available: the number is on screen */
    }
  }
  const action = "inline-flex min-h-11 items-center gap-2 rounded-lg px-4 text-sm font-semibold ring-1 ring-on-brand/50 hover:bg-on-brand/15";
  return (
    <div className="animate-fade-in rounded-2xl bg-brand px-6 py-8 text-center text-on-brand">
      <CheckCircle2 className="mx-auto h-10 w-10" aria-hidden />
      <h1 className="mt-3 font-serif text-2xl font-semibold sm:text-3xl">{t("st.submitted")}</h1>
      <p className="mt-4 text-sm">{t("st.yourRef")}</p>
      <p className="mt-1 text-2xl font-semibold tracking-wide sm:text-3xl">{reference}</p>
      <div className="mt-5 flex flex-wrap justify-center gap-2">
        <button onClick={copy} className={action}>
          <Copy className="h-4 w-4" aria-hidden /> {t("st.copy")}
        </button>
        <Link href={`/cases/${caseId}/complaint/print`} className={action}>
          <Printer className="h-4 w-4" aria-hidden /> {t("st.print")}
        </Link>
      </div>
    </div>
  );
}

function NextSteps() {
  const t = useT();
  return (
    <Card>
      <h2 className="font-serif text-xl font-semibold">{t("st.next")}</h2>
      <ol className="mt-3 list-decimal space-y-3 pl-5">
        {([1, 2, 3, 4] as const).map((n) => (
          <li key={n} className="pl-1">
            <span className="font-medium">{t(`st.next.${n}.title`)}</span>
            <span className="block text-sm text-muted">{t(`st.next.${n}.text`)}</span>
          </li>
        ))}
      </ol>
      <p className="mt-4 text-sm text-muted">{t("st.keepRef")}</p>
    </Card>
  );
}
