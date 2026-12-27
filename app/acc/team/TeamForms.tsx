"use client";
import { useState } from "react";
import { useRouter } from "@/lib/use-router";
import { Badge, Button, Card, ErrorBox, Input, Label } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { api } from "@/lib/fetcher";

export type Member = { id: string; name: string; languages: string[]; categories: string[]; max_open: number; senior: boolean; saved: boolean; open: number; leave: { id: string; from_date: string; to_date: string }[]; conflicts: { id: string; lsk_number: string }[] };

function MemberCard({ m }: { m: Member }) {
  const router = useRouter();
  const toast = useToast();
  const [sw, setSw] = useState(m.languages.includes("sw"));
  const [senior, setSenior] = useState(m.senior);
  const [max, setMax] = useState(m.max_open);
  const [cats, setCats] = useState(m.categories);
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const [lsk, setLsk] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  async function send(json: Record<string, unknown>, msg: string, after?: () => void) {
    setBusy(true);
    setError(null);
    try {
      await api("/api/office/team", { method: "POST", json });
      toast(msg);
      after?.();
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  const box = "h-4 w-4 accent-brand";
  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <h2 className="font-serif text-lg font-semibold">{m.name}</h2>
        {m.senior && <Badge tone="accent">Senior</Badge>}
        <span className="ml-auto text-sm text-muted">{m.open} open of {m.max_open}</span>
      </div>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 text-sm">
        <label className="flex items-center gap-2"><input type="checkbox" className={box} checked={sw} onChange={(e) => setSw(e.target.checked)} /> Works in Kiswahili</label>
        <label className="flex items-center gap-2"><input type="checkbox" className={box} checked={senior} onChange={(e) => setSenior(e.target.checked)} /> Senior officer</label>
        <label className="flex items-center gap-2">Case limit <Input type="number" min={0} max={200} className="w-20" value={max} onChange={(e) => setMax(Number(e.target.value))} /></label>
      </div>
      <fieldset>
        <legend className="text-sm font-medium">Experience</legend>
        <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-sm">
          {COMPLAINT_CATEGORIES.filter((c) => c !== "Other").map((c) => (
            <label key={c} className="flex items-center gap-2">
              <input type="checkbox" className={box} checked={cats.includes(c)} onChange={(e) => setCats(e.target.checked ? [...cats, c] : cats.filter((x) => x !== c))} /> {c}
            </label>
          ))}
        </div>
      </fieldset>
      <Button size="sm" disabled={busy} onClick={() => send({ action: "profile", staff_id: m.id, languages: sw ? ["en", "sw"] : ["en"], categories: cats, max_open: max, senior }, "Saved")}>Save</Button>
      <div className="grid gap-4 border-t border-line pt-3 sm:grid-cols-2">
        <div className="space-y-2">
          <p className="text-sm font-medium">Leave</p>
          <ul className="text-sm">
            {m.leave.map((l) => (
              <li key={l.id}>
                {l.from_date} to {l.to_date}{" "}
                <button type="button" className="text-xs text-muted underline" onClick={() => send({ action: "remove_leave", id: l.id }, "Leave removed")}>Remove</button>
              </li>
            ))}
            {m.leave.length === 0 && <li className="text-muted">None planned</li>}
          </ul>
          <div className="flex flex-wrap items-end gap-2">
            <div><Label htmlFor={`f-${m.id}`}>First day</Label><Input id={`f-${m.id}`} type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></div>
            <div><Label htmlFor={`t-${m.id}`}>Last day</Label><Input id={`t-${m.id}`} type="date" value={to} onChange={(e) => setTo(e.target.value)} /></div>
            <Button size="sm" variant="secondary" disabled={busy || !from || !to} onClick={() => send({ action: "add_leave", staff_id: m.id, from, to }, "Leave added", () => { setFrom(""); setTo(""); })}>Add</Button>
          </div>
        </div>
        <div className="space-y-2">
          <p className="text-sm font-medium">Must not deal with</p>
          <ul className="text-sm">
            {m.conflicts.map((c) => (
              <li key={c.id}>
                <span className="font-mono">{c.lsk_number}</span>{" "}
                <button type="button" className="text-xs text-muted underline" onClick={() => send({ action: "remove_conflict", id: c.id }, "Removed")}>Remove</button>
              </li>
            ))}
            {m.conflicts.length === 0 && <li className="text-muted">No conflicts declared</li>}
          </ul>
          <div className="flex flex-wrap items-end gap-2">
            <div><Label htmlFor={`l-${m.id}`}>Advocate&apos;s LSK number</Label><Input id={`l-${m.id}`} value={lsk} onChange={(e) => setLsk(e.target.value)} /></div>
            <Button size="sm" variant="secondary" disabled={busy || lsk.trim().length < 3} onClick={() => send({ action: "add_conflict", staff_id: m.id, lsk }, "Added", () => setLsk(""))}>Add</Button>
          </div>
        </div>
      </div>
      {error && <ErrorBox message={error} />}
    </Card>
  );
}

export default function TeamForms({ members }: { members: Member[] }) {
  if (!members.length) return <p className="text-sm text-muted">There are no officers yet. An admin adds them on the admin page.</p>;
  return (
    <div className="space-y-4">
      {members.map((m) => (
        <MemberCard key={m.id} m={m} />
      ))}
    </div>
  );
}
