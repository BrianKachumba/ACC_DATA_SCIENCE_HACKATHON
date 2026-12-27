"use client";
import { useState } from "react";
import Link from "next/link";
import { Button, Card, ErrorBox, Input } from "@/components/ui";
import { createClient } from "@/lib/db/browser";
import { api } from "@/lib/fetcher";

export default function DeleteData() {
  const [confirm, setConfirm] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<number | null>(null);

  async function del() {
    setBusy(true);
    setError(null);
    try {
      const res = await api<{ retainedComplaints: number }>("/api/me", { method: "DELETE" });
      await createClient().auth.signOut();
      setDone(res.retainedComplaints);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  if (done !== null) {
    return (
      <Card className="text-sm">
        <p className="font-medium">Your data has been deleted.</p>
        {done > 0 && <p className="mt-1 text-muted">{done} complaint(s) already submitted to the ACC are kept as part of its records, with only the entries you shared.</p>}
        <Link href="/" className="mt-2 inline-block text-brand underline">Go to the home page</Link>
      </Card>
    );
  }

  return (
    <Card className="space-y-3 border-danger/30">
      <p className="font-serif text-lg font-semibold text-danger">Delete my data</p>
      <p className="text-sm text-muted">
        This permanently deletes your account, cases, summaries, timeline, chats and draft complaints. Complaints you have already
        submitted to the ACC are kept as part of its records, with only the entries you chose to share.
      </p>
      <Input value={confirm} onChange={(e) => setConfirm(e.target.value)} placeholder="Type DELETE to confirm" />
      {error && <ErrorBox message={error} />}
      <Button variant="danger" disabled={confirm !== "DELETE" || busy} onClick={del} busy={busy}>{busy ? "Deleting…" : "Delete everything"}</Button>
    </Card>
  );
}
