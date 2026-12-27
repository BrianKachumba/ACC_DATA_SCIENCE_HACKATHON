"use client";
// Similar complaints (staff). Complaints RECEIVED, not findings: similarity reflects wording only.
import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Badge, Button, Card, ErrorBox, Spinner } from "@/components/ui";
import { STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";
import { api } from "@/lib/fetcher";

type Similar = {
  id: string;
  reference_number: string;
  category: string | null;
  status: ComplaintStatus;
  submitted_at: string;
  similarity: number | null;
  same_advocate: boolean;
  percentile?: number;
  shared?: string[];
};

export default function SimilarPanel({ complaintId }: { complaintId: string }) {
  const [data, setData] = useState<{ computed: boolean; similar: Similar[]; words?: Similar[] } | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async (compute = false) => {
    setBusy(true);
    setError(null);
    try {
      setData(await api(`/api/complaints/${complaintId}/similar`, { method: compute ? "POST" : "GET", wait: compute ? "Comparing complaints" : false }));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }, [complaintId]);

  useEffect(() => {
    load();
  }, [load]);

  const sameAdv = data?.similar.filter((s) => s.same_advocate) ?? [];
  const byMeaning = data?.similar.filter((s) => !s.same_advocate && s.similarity !== null) ?? [];

  return (
    <Card className="space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h3 className="font-semibold">Similar complaints received</h3>
          <p className="mt-0.5 max-w-2xl text-xs text-muted">
            Complaints received, not findings. Similarity is worked out by AI from the wording of each complaint (names and contact details removed).
            It helps spot patterns and possible duplicates; it does not mean the complaints are connected or well founded.
          </p>
        </div>
        <Button size="sm" variant="secondary" disabled={busy} onClick={() => load(true)}>
          {data?.computed ? "Refresh similarity" : "Compute similarity"}
        </Button>
      </div>

      {busy && !data && <Spinner />}
      {error && <ErrorBox message={error} onRetry={() => load()} />}

      {data && !data.computed && (
        <p className="rounded-lg bg-paper p-3 text-sm">
          Similarity has not been computed for this complaint yet. Click <strong>Compute similarity</strong>; it also prepares any older complaints that
          have not been processed.
        </p>
      )}

      {data && (
        <>
          <div>
            <p className="text-sm font-medium">Same advocate (matched by LSK number)</p>
            {sameAdv.length === 0 ? (
              <p className="text-sm text-muted">No other complaints received about this LSK number.</p>
            ) : (
              <SimilarList items={sameAdv} />
            )}
          </div>
          <div>
            <p className="text-sm font-medium">Tells a similar story (by shared words, no AI)</p>
            {!data.words?.length ? (
              <p className="text-sm text-muted">No other complaint tells a similar story.</p>
            ) : (
              <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
                {data.words.map((s) => (
                  <li key={s.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-3 py-2 text-sm">
                    <Link href={`/acc/complaints/${s.id}`} className="font-mono text-brand underline">{s.reference_number}</Link>
                    <span>{s.category ?? "Uncategorised"}</span>
                    <Badge>{STATUS_LABELS[s.status]}</Badge>
                    {s.same_advocate && <Badge tone="accent">Same advocate</Badge>}
                    {(s.percentile ?? 0) >= 0.98 && <Badge tone="warn">Unusually alike</Badge>}
                    <span className="w-full text-xs text-muted">
                      More alike than {Math.floor((s.percentile ?? 0) * 100)}% of all pairs on file{s.shared?.length ? `. Shared words: ${s.shared.join(", ")}` : ""}.
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <div>
            <p className="text-sm font-medium">Closest in meaning (AI)</p>
            {byMeaning.length === 0 ? (
              <p className="text-sm text-muted">{data.computed ? "No other complaints to compare yet." : "Compute similarity to see matches."}</p>
            ) : (
              <SimilarList items={byMeaning} />
            )}
          </div>
        </>
      )}
    </Card>
  );
}

function SimilarList({ items }: { items: Similar[] }) {
  return (
    <ul className="mt-2 divide-y divide-line rounded-lg border border-line">
      {items.map((s) => {
        const pct = s.similarity !== null ? Math.round(s.similarity * 100) : null;
        return (
          <li key={s.id} className="flex flex-wrap items-center gap-3 px-3 py-2 text-sm">
            <Link href={`/acc/complaints/${s.id}`} className="font-mono text-brand underline">
              {s.reference_number}
            </Link>
            <span className="min-w-0 flex-1 truncate">{s.category ?? "Uncategorised"}</span>
            <Badge>{STATUS_LABELS[s.status]}</Badge>
            {s.same_advocate && <Badge tone="accent">Same advocate</Badge>}
            {pct !== null && (
              <span className="flex w-36 items-center gap-2" title={`Wording similarity ${pct}%`}>
                <span className="h-2 flex-1 rounded-full bg-paper ring-1 ring-line">
                  <span className="block h-2 rounded-full bg-brand" style={{ width: `${Math.max(0, pct)}%` }} />
                </span>
                <span className="w-9 text-right text-xs tabular-nums text-muted">{pct}%</span>
              </span>
            )}
          </li>
        );
      })}
    </ul>
  );
}
