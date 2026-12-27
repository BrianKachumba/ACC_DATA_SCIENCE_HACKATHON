"use client";
import { useState } from "react";
import { useRouter } from "@/lib/use-router";
import { Button, Card, ErrorBox, Input, Label, Select, Textarea } from "@/components/ui";
import { api } from "@/lib/fetcher";

export default function AdminForms() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [role, setRole] = useState("officer");
  const [kb, setKb] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function go(fn: () => Promise<string>) {
    setBusy(true);
    setError(null);
    setMsg(null);
    try {
      setMsg(await fn());
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="grid gap-4 md:grid-cols-2">
      <Card className="space-y-3">
        <h2 className="font-serif text-lg font-semibold">Set a user&apos;s role</h2>
        <p className="text-xs text-muted">The person signs up first, then you promote them here.</p>
        <div><Label>Email</Label><Input type="email" value={email} onChange={(e) => setEmail(e.target.value)} /></div>
        <div><Label>Role</Label>
          <Select value={role} onChange={(e) => setRole(e.target.value)}>
            <option value="officer">Officer</option><option value="supervisor">Supervisor</option><option value="admin">Admin</option><option value="complainant">Complainant</option>
          </Select>
        </div>
        <Button disabled={busy || !email} onClick={() => go(async () => { await api("/api/admin/users", { method: "POST", json: { email, role } }); return `Role set to ${role}.`; })}>Save role</Button>
      </Card>
      <Card className="space-y-3">
        <h2 className="font-serif text-lg font-semibold">Add or update a knowledge base document</h2>
        <p className="text-xs text-muted">Paste a document in the kb/*.md format (front matter, then ## sections). Bulk loading: <code>npm run ingest</code>.</p>
        <Textarea rows={8} value={kb} onChange={(e) => setKb(e.target.value)} placeholder={"---\ntitle: ...\nsource_name: ...\ndoc_type: statute\nstatus: current\n---\n## s.1 ..."} />
        <Button disabled={busy || kb.length < 50} onClick={() => go(async () => { const r = await api<{ title: string; chunks: number }>("/api/admin/kb/ingest", { method: "POST", json: { text: kb } }); setKb(""); return `Ingested ${r.title} (${r.chunks} chunks).`; })}>{busy ? "Working…" : "Ingest"}</Button>
      </Card>
      {msg && <p className="text-sm text-brand md:col-span-2">{msg}</p>}
      {error && <div className="md:col-span-2"><ErrorBox message={error} /></div>}
    </div>
  );
}
