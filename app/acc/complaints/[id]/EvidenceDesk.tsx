"use client";
// The evidence desk: add a paper, see what both readings say, confirm it, and see which payments
// have a paper and which do not.
import { useRef, useState } from "react";
import { useRouter } from "@/lib/use-router";
import { Badge, Button, Card, ErrorBox, Input, Select } from "@/components/ui";
import { useToast } from "@/components/Toast";
import { api } from "@/lib/fetcher";
import { DOC_LABEL, DOC_TYPES, FIELDS, FIELD_LABEL, claimedPayments, reconcile, type Field, type Reading } from "@/lib/staff/evidence";
import type { Fact } from "@/lib/staff/ledger";
import { ksh } from "@/lib/staff/values";

export type PaperRow = {
  id: string;
  file_name: string;
  file_type: string;
  reading_a: Reading | null;
  reading_b: Reading | null;
  readers: { a?: string; b?: string };
  agreed: Reading | null;
  check_fields: Field[];
  fields: Reading | null;
  corrected_fields: Field[];
  confirmed_at: string | null;
  created_at: string;
};
const show = (f: Field, v: unknown) => (v == null ? "nothing" : f === "amount" ? ksh(Number(v)) : f === "doc_type" ? DOC_LABEL[v as Reading["doc_type"]] : String(v));

function PaperForm({ complaintId, p, canWork }: { complaintId: string; p: PaperRow; canWork: boolean }) {
  const router = useRouter();
  const toast = useToast();
  const [v, setV] = useState<Reading>(p.fields ?? p.agreed ?? { doc_type: "other", amount: null, date: null, payer: null, payee: null, ref: null });
  const [seen, setSeen] = useState<Field[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const done = !!p.confirmed_at;
  const todo = p.check_fields.filter((f) => !seen.includes(f));
  const set = (f: Field, x: unknown) => {
    setV({ ...v, [f]: x === "" ? null : x });
    if (!seen.includes(f)) setSeen([...seen, f]);
  };
  async function act(fn: () => Promise<unknown>, msg: string) {
    setBusy(true);
    setError(null);
    try {
      await fn();
      toast(msg);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Card className="space-y-3">
      <div className="flex flex-wrap items-center gap-2">
        <a href={`/api/complaints/${complaintId}/documents/${p.id}`} target="_blank" rel="noreferrer" className="font-medium text-brand underline">
          {p.file_name}
        </a>
        {done ? <Badge tone="brand">Confirmed</Badge> : todo.length ? <Badge tone="warn">{`${todo.length} to check`}</Badge> : <Badge>Ready to confirm</Badge>}
        <span className="ml-auto text-xs text-muted">Read by: {p.readers.a ?? "–"} and {p.readers.b ?? "–"}</span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {FIELDS.map((f) => {
          const differ = p.check_fields.includes(f);
          return (
            <div key={f} className={differ && !done && todo.includes(f) ? "rounded-lg bg-warn-soft p-2 ring-1 ring-warn/40" : "p-2"}>
              <label htmlFor={`${p.id}-${f}`} className="text-xs text-muted">
                {FIELD_LABEL[f]}
              </label>
              {f === "doc_type" ? (
                <Select id={`${p.id}-${f}`} value={v.doc_type} disabled={done || !canWork} onChange={(e) => set(f, e.target.value)}>
                  {DOC_TYPES.map((t) => (
                    <option key={t} value={t}>
                      {DOC_LABEL[t]}
                    </option>
                  ))}
                </Select>
              ) : (
                <Input id={`${p.id}-${f}`} type={f === "amount" ? "number" : f === "date" ? "date" : "text"} value={v[f] ?? ""} disabled={done || !canWork} onChange={(e) => set(f, f === "amount" ? (e.target.value ? Number(e.target.value) : "") : e.target.value)} />
              )}
              {differ && !done && (
                <p className="mt-1 text-xs">
                  First reading: <button type="button" className="underline" disabled={!canWork} onClick={() => set(f, p.reading_a?.[f] ?? "")}>{show(f, p.reading_a?.[f])}</button>. Second:{" "}
                  <button type="button" className="underline" disabled={!canWork} onClick={() => set(f, p.reading_b?.[f] ?? "")}>{show(f, p.reading_b?.[f])}</button>.
                  {todo.includes(f) && canWork && (
                    <button type="button" className="ml-1 text-muted underline" onClick={() => setSeen([...seen, f])}>
                      Leave empty
                    </button>
                  )}
                </p>
              )}
              {done && p.corrected_fields.includes(f) && <p className="mt-1 text-xs text-muted">Corrected by the officer (both readings said {show(f, p.agreed?.[f])})</p>}
            </div>
          );
        })}
      </div>
      {error && <ErrorBox message={error} />}
      {!done && canWork && (
        <div className="flex flex-wrap items-center gap-2">
          <Button size="sm" disabled={busy || todo.length > 0} onClick={() => act(() => api(`/api/complaints/${complaintId}/documents`, { method: "PATCH", json: { doc_id: p.id, fields: v }, wait: "Saving" }), "Paper confirmed")}>
            I have looked at the paper and this is right
          </Button>
          <Button size="sm" variant="ghost" disabled={busy} onClick={() => act(() => api(`/api/complaints/${complaintId}/documents`, { method: "DELETE", json: { doc_id: p.id } }), "Paper removed")}>
            Remove
          </Button>
          {todo.length > 0 && <span className="text-xs text-muted">Look at the highlighted fields first: the two readings differ.</span>}
        </div>
      )}
    </Card>
  );
}

export default function EvidenceDesk({ complaintId, papers, ledger, listed, canWork }: { complaintId: string; papers: PaperRow[]; ledger: Fact[]; listed: string[]; canWork: boolean }) {
  const router = useRouter();
  const input = useRef<HTMLInputElement>(null);
  const [ok, setOk] = useState(false);
  const [isImage, setIsImage] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [off, setOff] = useState<number[]>([]);
  const all = claimedPayments(ledger);
  const confirmed = papers.filter((p) => p.confirmed_at && p.fields).map((p) => ({ id: p.id, name: p.file_name, fields: p.fields! }));
  const r = reconcile(all.filter((_, i) => !off.includes(i)), confirmed);

  async function upload() {
    const f = input.current?.files?.[0];
    if (!f) return setError("Choose a file first.");
    setBusy(true);
    setError(null);
    try {
      const body = new FormData();
      body.set("file", f);
      body.set("ok_to_read", ok ? "yes" : "no");
      await api(`/api/complaints/${complaintId}/documents`, { method: "POST", body, wait: "Reading the paper twice" });
      if (input.current) input.current.value = "";
      setOk(false);
      setIsImage(false);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-4">
      <Card className="space-y-3">
        <h3 className="font-serif text-lg font-semibold">Money: what is said and what is shown</h3>
        <p className="text-sm">{r.sentence}</p>
        {all.length > 0 && (
          <table className="w-full text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1 pr-2">Count it</th>
                <th className="py-1 pr-3">Payment described</th>
                <th className="py-1 pr-3">Amount</th>
                <th className="py-1">Paper on file</th>
              </tr>
            </thead>
            <tbody>
              {all.map((p, i) => {
                const m = r.matched.find((x) => x.payment === p);
                return (
                  <tr key={i} className="border-t border-line/60 align-top">
                    <td className="py-1.5 pr-2">
                      <input type="checkbox" className="h-4 w-4 accent-brand" aria-label={`Count the payment of ${ksh(p.amount)}`} checked={!off.includes(i)} onChange={() => setOff(off.includes(i) ? off.filter((x) => x !== i) : [...off, i])} />
                    </td>
                    <td className="py-1.5 pr-3">
                      {p.text} <span className="text-xs text-muted">{p.date ?? "no date"} · {p.factIds.join(", ")}</span>
                    </td>
                    <td className="tabular whitespace-nowrap py-1.5 pr-3">{ksh(p.amount)}</td>
                    <td className="py-1.5">{off.includes(i) ? <span className="text-muted">Not counted</span> : m ? <Badge tone="brand">{m.paper.name}</Badge> : <Badge tone="warn">No paper yet</Badge>}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
        {r.duplicates.length > 0 && <p className="text-xs text-muted">Counted once: {r.duplicates.map((d) => `${d.paper.name} shows the same payment as ${d.of}`).join("; ")}.</p>}
        <p className="text-xs text-muted">Only papers an officer has confirmed are counted. A fee note or an agreement does not show that money was paid.</p>
      </Card>

      {canWork && (
        <Card className="space-y-3">
          <h3 className="font-semibold">Add a paper</h3>
          <p className="text-sm text-muted">Receipts, M-Pesa messages, bank slips, fee notes and agreements. PDF, PNG or JPEG, up to 4 MB. Each is read twice; anything the two readings disagree on comes to you.</p>
          <input ref={input} type="file" accept="application/pdf,image/png,image/jpeg" className="block text-sm" onChange={(e) => setIsImage(!!e.target.files?.[0] && e.target.files[0].type !== "application/pdf")} />
          {isImage && (
            <label className="flex items-start gap-2 rounded-lg bg-warn-soft p-3 text-sm ring-1 ring-warn/30">
              <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={ok} onChange={(e) => setOk(e.target.checked)} />
              <span>
                This picture may be sent to the AI. Names and phone numbers in a picture cannot be hidden first, and the free AI tier may keep what it is sent, so use made-up papers only. Without this tick the picture is stored and you type the details yourself.
              </span>
            </label>
          )}
          {error && <ErrorBox message={error} />}
          <Button size="sm" disabled={busy} onClick={upload} busy={busy}>
            {busy ? "Reading twice…" : "Add and read"}
          </Button>
        </Card>
      )}

      {papers.map((p) => (
        <PaperForm key={`${p.id}-${p.confirmed_at}`} complaintId={complaintId} p={p} canWork={canWork} />
      ))}

      <Card className="text-sm">
        <p className="font-medium">Documents the complainant says they have</p>
        {listed.length ? (
          <ul className="mt-1 list-disc pl-5">
            {listed.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        ) : (
          <p className="text-muted">None listed.</p>
        )}
      </Card>
    </div>
  );
}
