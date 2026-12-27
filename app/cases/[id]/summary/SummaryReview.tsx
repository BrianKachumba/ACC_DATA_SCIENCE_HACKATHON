"use client";
// 9.5 Summary review (the second view). Editable sections, "You said" vs "Assumed" labels
// (assumed items highlighted to check first), Regenerate with a note, Confirm.
import { useCallback, useEffect, useRef, useState } from "react";
import { useRouter } from "@/lib/use-router";
import clsx from "clsx";
import { Check, Pencil, Plus, Trash2 } from "lucide-react";
import { Badge, Breadcrumbs, Button, Card, ErrorBox, PageHeader, Textarea } from "@/components/ui";
import { StagedProgress } from "@/components/Progress";
import { useToast } from "@/components/Toast";
import { useT } from "@/components/LangProvider";
import { AiLabel, Disclaimer } from "@/components/ai";
import { api } from "@/lib/fetcher";
import type { ConfirmedSummary, SummaryItem } from "@/lib/ai/schemas";

type Initial = { id: string; ai_draft_json: ConfirmedSummary; user_edited_text: ConfirmedSummary | null; confirmed: boolean } | null;

const ITEM_SECTIONS: { key: "facts" | "parties" | "key_dates" | "desired_outcome"; title: string }[] = [
  { key: "facts", title: "What happened (facts)" },
  { key: "parties", title: "People and parties" },
  { key: "key_dates", title: "Key dates" },
  { key: "desired_outcome", title: "What you want" },
];

function pick(s: ConfirmedSummary): ConfirmedSummary {
  return {
    facts: s.facts ?? [],
    parties: s.parties ?? [],
    key_dates: s.key_dates ?? [],
    desired_outcome: s.desired_outcome ?? [],
    current_stage_meaning: s.current_stage_meaning ?? "",
    unclear_or_missing: s.unclear_or_missing ?? [],
  };
}

export default function SummaryReview({ caseId, caseTitle, initial, alreadyConfirmed }: { caseId: string; caseTitle: string; initial: Initial; alreadyConfirmed: boolean }) {
  const router = useRouter();
  const [summaryId, setSummaryId] = useState(initial?.id ?? null);
  const [draft, setDraft] = useState<ConfirmedSummary | null>(initial ? pick(initial.user_edited_text ?? initial.ai_draft_json) : null);
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [showRegen, setShowRegen] = useState(false);
  const toast = useToast();
  const t = useT();

  const generate = useCallback(async (regenNote?: string) => {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ summaryId: string; summary: ConfirmedSummary }>(`/api/cases/${caseId}/summary`, { method: "POST", json: { note: regenNote || undefined }, wait: false });
      setSummaryId(res.summaryId);
      setDraft(pick(res.summary));
      setShowRegen(false);
      setNote("");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }, [caseId]);

  const started = useRef(false);
  useEffect(() => {
    if (!initial && !started.current) {
      started.current = true;
      generate();
    }
  }, [initial, generate]);

  async function confirm() {
    if (!draft || !summaryId) return;
    setSaving(true);
    setError(null);
    try {
      const cleaned = { ...draft };
      for (const s of ITEM_SECTIONS) cleaned[s.key] = draft[s.key].filter((i) => i.text.trim());
      cleaned.unclear_or_missing = draft.unclear_or_missing.filter((x) => x.trim());
      await api(`/api/cases/${caseId}/summary`, { method: "PUT", json: { summaryId, edited: cleaned } });
      toast("Summary confirmed");
      router.push(alreadyConfirmed ? `/cases/${caseId}` : `/cases/${caseId}/stage-form`);
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  }

  function updateItem(key: (typeof ITEM_SECTIONS)[number]["key"], i: number, patch: Partial<SummaryItem>) {
    if (!draft) return;
    const items = draft[key].map((it, j) => (j === i ? { ...it, ...patch } : it));
    setDraft({ ...draft, [key]: items });
  }

  const assumedCount = draft ? ITEM_SECTIONS.reduce((n, s) => n + draft[s.key].filter((i) => i.source === "assumed").length, 0) : 0;
  const toCheck = draft
    ? ITEM_SECTIONS.flatMap((s) => draft[s.key].map((item, i) => ({ section: s, item, i })).filter((x) => x.item.source === "assumed"))
    : [];

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <Breadcrumbs items={[{ label: "My cases", href: "/cases" }, { label: caseTitle, href: alreadyConfirmed ? `/cases/${caseId}` : undefined }, { label: "Summary" }]} />
      <PageHeader title="Check your summary" subtitle={`Step 2 of 3 · ${caseTitle}. This becomes your case record once you confirm it.`} />

      {loading && (
        <Card>
          <StagedProgress steps={["Reading your description…", "Picking out facts, people and dates…", "Marking anything that is assumed…", "Writing your summary…"]} every={4000} />
        </Card>
      )}
      {error && <ErrorBox message={error} onRetry={() => generate()} retryLabel={t("common.tryAgain")} />}

      {draft && !loading && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <AiLabel />
            {assumedCount > 0 && <Badge tone="warn">{assumedCount} assumed item{assumedCount > 1 ? "s" : ""} to check first</Badge>}
          </div>
          <Disclaimer />

          {toCheck.length > 0 && (
            <Card className="bg-warn-soft/60 ring-warn/40">
              <h2 className="font-serif text-lg font-semibold">
                {toCheck.length === 1 ? "1 thing to check first" : `${toCheck.length} things to check first`}
              </h2>
              <p className="mt-1 text-sm text-muted">HakiLens assumed these. Confirm each one, or edit it so it matches what really happened.</p>
              <ul className="mt-3 space-y-2">
                {toCheck.map(({ section, item, i }) => (
                  <li key={`${section.key}-${i}`} className="flex flex-wrap items-start gap-3 rounded-xl bg-card p-3 ring-1 ring-line">
                    <span className="min-w-0 flex-1 text-sm">
                      <span className="block text-xs text-muted">{section.title}</span>
                      {item.text}
                    </span>
                    <span className="flex shrink-0 gap-1">
                      <Button size="sm" variant="secondary" onClick={() => updateItem(section.key, i, { source: "user_said" })}>
                        <Check className="h-4 w-4" aria-hidden /> Looks right
                      </Button>
                      <Button size="sm" variant="ghost" onClick={() => { const el = document.getElementById(`item-${section.key}-${i}`); el?.scrollIntoView({ behavior: "smooth", block: "center" }); el?.focus(); }}>
                        <Pencil className="h-4 w-4" aria-hidden /> Edit
                      </Button>
                    </span>
                  </li>
                ))}
              </ul>
            </Card>
          )}

          {ITEM_SECTIONS.map((s) => (
            <Card key={s.key}>
              <h2 className="font-serif text-lg font-semibold">{s.title}</h2>
              <ul className="mt-3 space-y-2">
                {draft[s.key].map((item, i) => (
                  <li key={i} className={clsx("rounded-xl p-2", item.source === "assumed" ? "bg-warn-soft ring-1 ring-warn/40" : "bg-paper/60")}>
                    <div className="mb-1 flex items-center justify-between">
                      <button
                        type="button"
                        onClick={() => updateItem(s.key, i, { source: item.source === "assumed" ? "user_said" : "assumed" })}
                        title="Mark as checked"
                      >
                        {item.source === "assumed" ? <Badge tone="warn">Assumed: please check</Badge> : <Badge tone="brand">You said</Badge>}
                      </button>
                      <button type="button" aria-label="Remove" onClick={() => setDraft({ ...draft, [s.key]: draft[s.key].filter((_, j) => j !== i) })} className="text-muted hover:text-danger">
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </div>
                    <Textarea
                      id={`item-${s.key}-${i}`}
                      value={item.text}
                      onChange={(e) => updateItem(s.key, i, { text: e.target.value, source: "user_said" })}
                      className="min-h-0 border-0 bg-transparent p-1"
                      rows={Math.max(1, Math.ceil(item.text.length / 80))}
                    />
                  </li>
                ))}
              </ul>
              <Button type="button" variant="ghost" size="sm" className="mt-2" onClick={() => setDraft({ ...draft, [s.key]: [...draft[s.key], { text: "", source: "user_said" }] })}>
                <Plus className="h-4 w-4" /> Add
              </Button>
            </Card>
          ))}

          <Card>
            <h2 className="font-serif text-lg font-semibold">Where you are in the process</h2>
            <Textarea className="mt-2" value={draft.current_stage_meaning} onChange={(e) => setDraft({ ...draft, current_stage_meaning: e.target.value })} />
          </Card>

          <Card>
            <h2 className="font-serif text-lg font-semibold">What is unclear or missing</h2>
            <p className="text-xs text-muted">You can answer these later in the next step or in your timeline.</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
              {draft.unclear_or_missing.map((u, i) => <li key={i}>{u}</li>)}
            </ul>
          </Card>

          {showRegen && (
            <Card className="space-y-2">
              <p className="text-sm font-medium">What should the new summary fix? (optional)</p>
              <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. You missed that the hearing was moved to March." />
              <div className="flex gap-2">
                <Button type="button" onClick={() => generate(note)}>Regenerate</Button>
                <Button type="button" variant="secondary" onClick={() => setShowRegen(false)}>Cancel</Button>
              </div>
            </Card>
          )}

          <div className="sticky bottom-0 -mx-4 flex flex-wrap items-center justify-end gap-2 border-t border-line bg-paper/95 px-4 py-3 backdrop-blur">
            {assumedCount > 0 && <span className="mr-auto text-xs text-warn">{assumedCount} still to check</span>}
            <Button type="button" variant="ghost" onClick={() => setShowRegen(true)}>Regenerate</Button>
            <Button type="button" onClick={confirm} disabled={saving} busy={saving}>{saving ? "Saving…" : "Confirm summary"}</Button>
          </div>
        </>
      )}
    </div>
  );
}
