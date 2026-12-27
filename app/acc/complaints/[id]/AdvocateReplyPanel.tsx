"use client";
// Staff tab: make a reply link for the advocate, print the notice letter, read the response.
import { useState } from "react";
import { useRouter } from "@/lib/use-router";
import { Badge, Button, Card, ErrorBox } from "@/components/ui";
import { api } from "@/lib/fetcher";
import { linkState } from "@/lib/reply/state";

export type ReplyLinkRow = { id: string; created_at: string; created_by: string | null; respond_by: string; expires_at: string; revoked_at: string | null; first_opened_at: string | null };
export type AdvocateReply = { id: string; link_id: string; responder_name: string; response_text: string; submitted_at: string };

const STATE_LABEL = { active: "Waiting for a response", expired: "Expired", revoked: "Withdrawn", answered: "Answered" } as const;
const when = (d: string) => new Date(d).toLocaleString("en-KE", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Africa/Nairobi" });
const day = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });

export default function AdvocateReplyPanel({
  complaintId,
  open,
  links,
  replies,
  name,
}: {
  complaintId: string;
  open: boolean;
  links: ReplyLinkRow[];
  replies: AdvocateReply[];
  name: (id: string | null) => string;
}) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [made, setMade] = useState<{ url: string; token: string; respondBy: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const answered = new Set(replies.map((r) => r.link_id));

  async function make() {
    setBusy(true);
    setError(null);
    try {
      const r = await api<{ url: string; token: string; respondBy: string }>(`/api/complaints/${complaintId}/advocate-link`, { method: "POST", wait: "Making the link" });
      setMade(r);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  async function withdraw(linkId: string) {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/complaints/${complaintId}/advocate-link`, { method: "PATCH", json: { linkId } });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3 text-sm">
        <h2 className="font-serif text-lg font-semibold">Advocate&apos;s right of reply</h2>
        <p className="text-muted">
          Make a private link for the advocate. They can read the complaint (without the complainant&apos;s phone, email or ID) and send one response, which
          appears here. Print the notice letter to send it, or paste the link into an email from the ACC.
        </p>
        {made ? (
          <div className="space-y-2 rounded-lg bg-brand-soft p-3">
            <p className="font-medium">Reply link made. It is shown only now, so copy it or print the letter before you leave this page.</p>
            <p className="break-all font-mono text-xs">{made.url}</p>
            <div className="flex flex-wrap gap-2">
              <Button
                size="sm"
                variant="secondary"
                onClick={async () => {
                  await navigator.clipboard.writeText(made.url);
                  setCopied(true);
                }}
              >
                {copied ? "Copied" : "Copy link"}
              </Button>
              <a href={`/acc/complaints/${complaintId}/notice?t=${encodeURIComponent(made.token)}`} target="_blank" rel="noopener" className="inline-flex min-h-9 items-center rounded-lg bg-brand px-3 text-sm font-medium text-on-brand">
                Print notice letter
              </a>
            </div>
            <p className="text-xs text-muted">Response due by {day(made.respondBy)}.</p>
          </div>
        ) : open ? (
          <Button size="sm" disabled={busy} onClick={make}>
            {links.some((l) => linkState(l, answered.has(l.id)) === "active") ? "Make a new link (withdraws the current one)" : "Make reply link"}
          </Button>
        ) : (
          <p className="text-muted">The complaint is closed, so no new link can be made.</p>
        )}
        {error && <ErrorBox message={error} />}
      </Card>

      {replies.map((r) => (
        <Card key={r.id} className="space-y-2 text-sm">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="font-semibold">Response from {r.responder_name}</p>
            <span className="text-xs text-muted">{when(r.submitted_at)}</span>
          </div>
          <p className="whitespace-pre-wrap">{r.response_text}</p>
          <p className="text-xs text-muted">The advocate&apos;s own account. Like the complaint, it is a statement, not a finding.</p>
        </Card>
      ))}

      {links.length > 0 && (
        <Card className="text-sm">
          <p className="font-medium">Links</p>
          <ul className="mt-2 space-y-2">
            {links.map((l) => {
              const s = linkState(l, answered.has(l.id));
              return (
                <li key={l.id} className="flex flex-wrap items-center gap-2 border-l-2 border-line pl-3">
                  <Badge tone={s === "answered" ? "brand" : s === "active" ? "accent" : "neutral"}>{STATE_LABEL[s]}</Badge>
                  <span>
                    Made {when(l.created_at)} by {name(l.created_by)}, due {day(l.respond_by)}
                    {l.first_opened_at ? `, first opened ${when(l.first_opened_at)}` : ", not opened yet"}
                  </span>
                  {s === "active" && (
                    <button type="button" className="text-xs text-danger underline" disabled={busy} onClick={() => withdraw(l.id)}>
                      Withdraw
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </Card>
      )}
    </div>
  );
}
