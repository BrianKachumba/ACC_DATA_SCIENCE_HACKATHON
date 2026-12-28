"use client";
// Writing to the advocate: draft a letter, see every value in it traced to the file, and send it,
// or ask a supervisor when the check finds something.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/lib/use-router";
import clsx from "clsx";
import { Badge, Button, ErrorBox, Input, Label, Select, Textarea } from "@/components/ui";
import MadeBy from "@/components/MadeBy";
import { useToast } from "@/components/Toast";
import { nairobiDay } from "@/lib/config/acc";
import { api } from "@/lib/fetcher";
import { RULES, type LetterCheck } from "@/lib/staff/letter-check";
import { AUTHOR_LABEL, type Fact } from "@/lib/staff/ledger";

export type LetterRow = { id: string; body: string; verdict: string; reason: string | null; status: "waiting" | "approved" | "returned" | "sent"; review_note: string | null; created_by: string | null; created_at: string };
const VERDICT = { ok: { tone: "brand", text: "Ready to send" }, review: { tone: "warn", text: "A supervisor should look first" }, block: { tone: "danger", text: "Not ready: fix the points below" } } as const;

/** The letter with every checked value marked, so the eye goes to the ones that need work. */
function Marked({ text, check }: { text: string; check: LetterCheck }) {
  const out: React.ReactNode[] = [];
  let at = 0;
  for (const [i, f] of [...check.findings].sort((a, b) => a.index - b.index).entries()) {
    if (f.index < at || f.index >= text.length) continue;
    out.push(text.slice(at, f.index));
    out.push(
      <mark key={i} title={f.message} className={clsx("rounded px-0.5 text-ink", f.level === "ok" ? "bg-brand-soft" : f.level === "review" ? "bg-warn-soft ring-1 ring-warn/50" : "bg-danger-soft ring-1 ring-danger/50")}>
        {text.slice(f.index, f.index + f.text.length)}
      </mark>,
    );
    at = f.index + f.text.length;
  }
  out.push(text.slice(at));
  return <p className="whitespace-pre-wrap text-sm leading-relaxed">{out}</p>;
}

const inDays = (n: number) => nairobiDay(new Date(Date.now() + n * 86_400_000));

export default function LetterDesk(props: {
  complaintId: string;
  text: string;
  setText: (t: string) => void;
  isSupervisor: boolean;
  letters: LetterRow[];
  ledger: Fact[];
  hasReply: boolean;
  /** Tells the parent whether this wording may be sent now, and the reason a supervisor gave. */
  onReady: (ready: boolean, overrideReason: string | null) => void;
}) {
  const { complaintId, text } = props;
  const router = useRouter();
  const toast = useToast();
  const [check, setCheck] = useState<{ text: string; check: LetterCheck; by_rule: boolean } | null>(null);
  const [purpose, setPurpose] = useState<"first" | "reminder" | "clarify">(props.hasReply ? "clarify" : "first");
  const [lang, setLang] = useState<"en" | "sw">("en");
  const [note, setNote] = useState("");
  const [replyBy, setReplyBy] = useState(inDays(14));
  const [made, setMade] = useState<{ by: "ai" | "rules"; model: string | null } | null>(null);
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const onReady = useRef(props.onReady);
  onReady.current = props.onReady;

  const approved = props.letters.find((l) => l.status === "approved" && l.body.trim() === text.trim());
  const current = check && check.text === text ? check : null;
  const clear = !!current && current.check.verdict === "ok" && (!current.by_rule || props.isSupervisor);
  const ready = !!text.trim() && (clear || !!approved || (props.isSupervisor && !!current && reason.trim().length >= 5));

  useEffect(() => {
    onReady.current(ready, clear || approved ? null : reason.trim() || null);
  }, [ready, clear, approved, reason]);

  // Check as the officer types, half a second after they stop.
  useEffect(() => {
    if (text.trim().length < 2) return;
    const t = setTimeout(async () => {
      try {
        const r = await api<{ check: LetterCheck; by_rule: boolean }>(`/api/complaints/${complaintId}/letters`, { method: "POST", json: { action: "check", body: text }, wait: false });
        setCheck({ text, ...r });
      } catch (e) {
        setError((e as Error).message);
      }
    }, 500);
    return () => clearTimeout(t);
  }, [text, complaintId]);

  async function act(name: string, fn: () => Promise<void>) {
    setBusy(name);
    setError(null);
    try {
      await fn();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }
  const draft = () =>
    act("draft", async () => {
      const r = await api<{ body: string; made_by: "ai" | "rules"; model: string | null }>(`/api/complaints/${complaintId}/letters`, { method: "POST", json: { action: "draft", purpose, lang, note, reply_by: replyBy }, wait: "Writing the letter" });
      props.setText(r.body);
      setMade({ by: r.made_by, model: r.model });
    });
  const ask = () =>
    act("ask", async () => {
      await api(`/api/complaints/${complaintId}/letters`, { method: "POST", json: { action: "ask", body: text, reason }, wait: "Sending to a supervisor" });
      toast("Sent to a supervisor");
      setReason("");
      router.refresh();
    });

  const facts = new Map(props.ledger.map((f) => [f.id, f]));
  const problems = current?.check.findings.filter((f) => f.level !== "ok") ?? [];
  const fine = current?.check.findings.filter((f) => f.level === "ok") ?? [];
  const waiting = props.letters.filter((l) => l.status === "waiting" || l.status === "returned" || l.status === "approved");

  return (
    <div className="space-y-4">
      <div className="space-y-3 rounded-lg bg-paper p-3 ring-1 ring-line">
        <p className="text-sm font-medium">Draft a letter from the file</p>
        <div className="grid gap-3 sm:grid-cols-3">
          <div>
            <Label htmlFor="lt-p">Purpose</Label>
            <Select id="lt-p" value={purpose} onChange={(e) => setPurpose(e.target.value as typeof purpose)}>
              <option value="first">Ask for the advocate&apos;s side</option>
              <option value="reminder">Reminder</option>
              {props.hasReply && <option value="clarify">Ask about open points</option>}
            </Select>
          </div>
          <div>
            <Label htmlFor="lt-l">Language</Label>
            <Select id="lt-l" value={lang} onChange={(e) => setLang(e.target.value as "en")}>
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </Select>
          </div>
          <div>
            <Label htmlFor="lt-d">Reply by</Label>
            <Input id="lt-d" type="date" min={inDays(1)} max={inDays(89)} value={replyBy} onChange={(e) => setReplyBy(e.target.value)} />
          </div>
        </div>
        <div className="flex flex-wrap items-end gap-2">
          <div className="min-w-[14rem] flex-1">
            <Label htmlFor="lt-n" hint="Optional">Anything to ask about in particular</Label>
            <Input id="lt-n" value={note} maxLength={500} onChange={(e) => setNote(e.target.value)} />
          </div>
          <Button size="sm" variant="secondary" disabled={!!busy} onClick={draft} busy={busy === "draft"}>
            {busy === "draft" ? "Drafting…" : "Draft it"}
          </Button>
        </div>
      </div>

      <div>
        <Label htmlFor="msg-a" hint="The greeting, the reference and the ACC's name are added when it is sent.">Letter to the advocate</Label>
        <Textarea id="msg-a" rows={9} maxLength={2000} value={text} onChange={(e) => props.setText(e.target.value)} />
        {made && <div className="mt-1"><MadeBy by={made.by} model={made.model} /></div>}
      </div>
      {error && <ErrorBox message={error} />}

      {text.trim() && (
        <div className="space-y-3 rounded-lg p-3 ring-1 ring-line" aria-live="polite">
          <div className="flex flex-wrap items-center gap-2">
            <p className="text-sm font-medium">Letter check</p>
            {current ? <Badge tone={VERDICT[current.check.verdict].tone}>{VERDICT[current.check.verdict].text}</Badge> : <span className="text-xs text-muted">Checking…</span>}
            {current?.by_rule && <Badge tone="warn">An office rule: a supervisor approves letters on this case</Badge>}
            {approved && <Badge tone="brand">Approved by a supervisor</Badge>}
          </div>
          {current && (
            <>
              <Marked text={text} check={current.check} />
              {problems.length > 0 && (
                <ul className="space-y-2 text-sm">
                  {problems.map((f, i) => (
                    <li key={i} className={clsx("rounded-lg p-2", f.level === "block" ? "bg-danger-soft" : "bg-warn-soft")}>
                      <span className="font-medium">“{f.text.length > 90 ? `${f.text.slice(0, 90)}…` : f.text}”</span> {f.message}
                      <span className="block text-xs text-muted">Rule: {RULES[f.rule]}.</span>
                    </li>
                  ))}
                </ul>
              )}
              {fine.length > 0 && (
                <details className="text-xs text-muted">
                  <summary className="cursor-pointer">{fine.length} value{fine.length > 1 ? "s" : ""} traced to the file</summary>
                  <ul className="mt-1 space-y-1">
                    {fine.map((f, i) => (
                      <li key={i}>
                        <span className="text-ink">{f.text}</span>: {f.message}
                        {f.sources.map((s) => ` ${s.id} (${AUTHOR_LABEL[s.who].toLowerCase()}: ${(facts.get(s.id)?.text ?? "").slice(0, 80)})`).join(";")}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
          {current && !clear && !approved && (
            <div className="flex flex-wrap items-end gap-2 border-t border-line pt-3">
              <div className="min-w-[14rem] flex-1">
                <Label htmlFor="lt-r">{props.isSupervisor ? "Why it is right to send it as it is" : "Is it right as it is? Tell the supervisor why"}</Label>
                <Input id="lt-r" value={reason} maxLength={500} onChange={(e) => setReason(e.target.value)} />
              </div>
              {!props.isSupervisor && (
                <Button size="sm" variant="secondary" disabled={!!busy || reason.trim().length < 5} onClick={ask}>
                  Ask a supervisor
                </Button>
              )}
            </div>
          )}
        </div>
      )}

      {waiting.length > 0 && (
        <ul className="space-y-2 text-sm">
          {waiting.map((l) => (
            <li key={l.id} className="rounded-lg bg-paper p-3">
              <p className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <Badge tone={l.status === "approved" ? "brand" : l.status === "returned" ? "danger" : "warn"}>{l.status === "waiting" ? "Waiting for a supervisor" : l.status === "approved" ? "Approved: ready to send" : "Sent back to you"}</Badge>
                {new Date(l.created_at).toLocaleString("en-KE")}
              </p>
              <p className="mt-1 line-clamp-3 whitespace-pre-wrap">{l.body}</p>
              {l.review_note && <p className="mt-1 font-medium">Supervisor: {l.review_note}</p>}
              <Button size="sm" variant="ghost" onClick={() => props.setText(l.body)}>
                {l.status === "approved" ? "Use this letter" : "Edit this letter"}
              </Button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
