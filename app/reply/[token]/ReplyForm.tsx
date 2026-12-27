"use client";
// The advocate's response form. One response per link.
import { useState } from "react";
import { Button, Card, ErrorBox, FieldError, Input, Label, Textarea } from "@/components/ui";
import { api } from "@/lib/fetcher";

export default function ReplyForm({ token, respondBy }: { token: string; respondBy: string }) {
  const [name, setName] = useState("");
  const [text, setText] = useState("");
  const [confirm, setConfirm] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const [sent, setSent] = useState(false);

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    const v: Record<string, string> = {};
    if (name.trim().length < 2) v.name = "Please give your name.";
    if (text.trim().length < 20) v.text = "Please write at least a few sentences.";
    if (!confirm) v.confirm = "Tick the box to confirm.";
    setErrs(v);
    if (Object.keys(v).length) return;
    setBusy(true);
    setError(null);
    try {
      await api(`/api/reply/${encodeURIComponent(token)}`, { method: "POST", json: { name, text, confirm }, wait: "Sending" });
      setSent(true);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (sent)
    return (
      <Card className="text-sm">
        <p className="font-semibold">Your response has been sent.</p>
        <p className="mt-1">Thank you. ACC staff will read it with the complaint. You do not need to do anything more here.</p>
      </Card>
    );

  return (
    <Card>
      <form onSubmit={submit} className="space-y-4" noValidate>
        <h2 className="font-serif text-lg font-semibold">Your response</h2>
        <p className="text-sm text-muted">Please respond by {respondBy}. You can send one response with this link, so include everything you want the ACC to know.</p>
        <div>
          <Label htmlFor="name">Your name</Label>
          <Input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" aria-describedby={errs.name ? "name_err" : undefined} />
          <FieldError id="name_err" message={errs.name} />
        </div>
        <div>
          <Label htmlFor="text" hint="Your account of what happened, and any documents you can send to the ACC (list them here).">Response</Label>
          <Textarea id="text" className="min-h-60" value={text} maxLength={10000} onChange={(e) => setText(e.target.value)} aria-describedby={errs.text ? "text_err" : undefined} />
          <FieldError id="text_err" message={errs.text} />
        </div>
        <label className="flex items-start gap-3 rounded-lg bg-paper p-3 text-sm ring-1 ring-line">
          <input type="checkbox" className="mt-0.5 h-4 w-4 shrink-0 accent-brand" checked={confirm} onChange={(e) => setConfirm(e.target.checked)} aria-describedby={errs.confirm ? "confirm_err" : undefined} />
          <span>I am the advocate named in this complaint, or I am responding on their behalf, and I understand this response goes to ACC staff.</span>
        </label>
        <FieldError id="confirm_err" message={errs.confirm} />
        {error && <ErrorBox message={error} />}
        <Button type="submit" disabled={busy} busy={busy}>{busy ? "Sending…" : "Send response"}</Button>
      </form>
    </Card>
  );
}
