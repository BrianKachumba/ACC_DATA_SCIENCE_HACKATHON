"use client";
import { useState } from "react";
import { CheckCircle2, AlertTriangle, XCircle } from "lucide-react";
import { Button, Card, Input, Label } from "@/components/ui";
import { api } from "@/lib/fetcher";

type Result = { result: "intact" | "changed" | "no_match"; unchanged?: boolean; chain_ok?: boolean; events?: number; filed_on?: string | null };

export default function VerifyForm({ initialRef, initialCode }: { initialRef: string; initialCode: string }) {
  const [ref, setRef] = useState(initialRef);
  const [code, setCode] = useState(initialCode);
  const [busy, setBusy] = useState(false);
  const [res, setRes] = useState<Result | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function check(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    setRes(null);
    try {
      setRes(await api<Result>("/api/verify", { method: "POST", json: { reference: ref, code }, wait: "Checking" }));
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <Card>
      <form onSubmit={check} className="space-y-4">
        <div>
          <Label htmlFor="ref" hint="For example ACC-2026-000123">Reference number</Label>
          <Input id="ref" value={ref} onChange={(e) => setRef(e.target.value)} required />
        </div>
        <div>
          <Label htmlFor="code" hint="16 characters, for example 3F9A-12CD-77B0-E451, or the full fingerprint">Receipt code</Label>
          <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} required className="font-mono" />
        </div>
        <Button type="submit" disabled={busy} busy={busy}>{busy ? "Checking…" : "Check receipt"}</Button>
      </form>
      {error && <p className="mt-4 text-sm text-danger">{error}</p>}
      {res && (
        <div role="status" className="mt-5 rounded-xl p-4 ring-1 ring-line">
          {res.result === "intact" && (
            <p className="flex items-start gap-2 text-brand">
              <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <span>
                <strong>Receipt matches. The complaint is unchanged since it was filed{res.filed_on ? ` on ${res.filed_on}` : ""}</strong>, and its record of {res.events} event
                {res.events === 1 ? "" : "s"} is intact.
              </span>
            </p>
          )}
          {res.result === "changed" && (
            <p className="flex items-start gap-2 text-danger">
              <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0" aria-hidden />
              <span>
                <strong>The receipt matches, but something changed after filing:</strong> {res.unchanged ? "" : "the stored complaint differs from what was filed. "}
                {res.chain_ok ? "" : "The record of events has been altered. "}Contact the Commission and quote this result.
              </span>
            </p>
          )}
          {res.result === "no_match" && (
            <p className="flex items-start gap-2 text-ink">
              <XCircle className="mt-0.5 h-5 w-5 shrink-0 text-muted" aria-hidden />
              <span>No filed complaint matches this reference and receipt code. Check both and try again.</span>
            </p>
          )}
        </div>
      )}
    </Card>
  );
}
