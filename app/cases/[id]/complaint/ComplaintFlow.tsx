"use client";
// 9.8 Steps: (1) eligibility explainer, (2) tick what to share, (3) AI drafts the pack,
// (4) review and edit the facts-only chronology and outcome, (5) truth declaration, (6) submit.
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Plus, Trash2 } from "lucide-react";
import { Badge, Button, Card, ErrorBox, Input, Label, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { AiLabel, ConfidenceBadge, Disclaimer, MissingFacts } from "@/components/ai";
import { COMPLAINT_CATEGORIES, ACC_CONFIG } from "@/lib/config/acc";
import type { ComplaintPack } from "@/lib/ai/schemas";
import { api } from "@/lib/fetcher";
import LskCheck from "@/components/LskCheck";

type Milestone = { id: string; occurred_on: string; kind: string; raw_text: string; advocate_advice_text: string | null };
type Draft = { id: string; structured_json: ComplaintPack; shared_milestone_ids: string[] } | null;

export default function ComplaintFlow({ caseId, caseTitle, stage, milestones, draft }: { caseId: string; caseTitle: string; stage: string; milestones: Milestone[]; draft: Draft }) {
  const router = useRouter();
  const [step, setStep] = useState<1 | 2 | 3>(draft ? 3 : 1);
  const [shared, setShared] = useState<string[]>(draft?.shared_milestone_ids ?? milestones.map((m) => m.id));
  const [complaintId, setComplaintId] = useState<string | null>(draft?.id ?? null);
  const [pack, setPack] = useState<ComplaintPack | null>(draft?.structured_json ?? null);
  const [meta, setMeta] = useState<{ confidence: "high" | "medium" | "low"; missing_facts: string[] } | null>(null);
  const [truth, setTruth] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function draftPack() {
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ complaintId: string; pack: ComplaintPack; confidence: "high" | "medium" | "low"; missing_facts: string[] }>(
        `/api/cases/${caseId}/complaint/draft`,
        { method: "POST", json: { shared_milestone_ids: shared } },
      );
      setComplaintId(res.complaintId);
      setPack(res.pack);
      setMeta({ confidence: res.confidence, missing_facts: res.missing_facts });
      setStep(3);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setLoading(false);
    }
  }

  async function saveAndPrint() {
    if (!pack || !complaintId) return;
    setError(null);
    try {
      await api(`/api/cases/${caseId}/complaint/draft`, { method: "PATCH", json: { complaint_id: complaintId, pack, shared_milestone_ids: shared } });
      window.open(`/cases/${caseId}/complaint/print`, "_blank");
    } catch (e) {
      setError((e as Error).message);
    }
  }

  async function submit() {
    if (!pack || !complaintId) return;
    if (!truth) return setError("Please confirm the truth declaration.");
    setLoading(true);
    setError(null);
    try {
      const cleaned: ComplaintPack = {
        ...pack,
        chronology: pack.chronology.filter((c) => c.fact.trim()),
        issues_raised: pack.issues_raised.filter((x) => x.trim()),
        documents_list: pack.documents_list.filter((x) => x.trim()),
      };
      await api("/api/complaints", { method: "POST", json: { complaint_id: complaintId, pack: cleaned, shared_milestone_ids: shared, truth_declaration: true } });
      router.refresh();
    } catch (e) {
      setError((e as Error).message);
      setLoading(false);
    }
  }

  const set = <K extends keyof ComplaintPack>(k: K, v: ComplaintPack[K]) => pack && setPack({ ...pack, [k]: v });

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title="Prepare a complaint to the ACC" subtitle={caseTitle} />

      {step === 1 && (
        <Card className="space-y-3 text-sm">
          <h2 className="font-serif text-lg font-semibold">Before you start</h2>
          <p>
            The Advocates Complaints Commission (ACC) looks into complaints from the public about the conduct of advocates, for
            example about fees, money held for a client, delay, poor communication, or not releasing a file. It does not decide
            your court case or act as your lawyer.
          </p>
          <p>
            A complaint describes facts, not accusations. Your advocate will usually be given a chance to respond. Read the ACC&apos;s
            official guidance to check your matter is one it handles:{" "}
            <a href={ACC_CONFIG.officialGuidanceUrl} target="_blank" rel="noreferrer" className="text-brand underline">official ACC guidance</a>.
          </p>
          <LskCheck compact />
          {stage !== "S6" && <p className="rounded-lg bg-paper p-3">Often the first step is to raise your concern with your advocate in writing. The Process check in your workspace can help you prepare questions.</p>}
          <div className="flex justify-end">
            <Button onClick={() => setStep(2)}>Continue</Button>
          </div>
        </Card>
      )}

      {step === 2 && (
        <Card className="space-y-3">
          <h2 className="font-serif text-lg font-semibold">Choose what to share</h2>
          <p className="text-sm text-muted">ACC staff will only ever see the timeline entries you tick. Everything else stays private to you.</p>
          {milestones.length === 0 ? (
            <p className="rounded-lg bg-warn-soft p-3 text-sm text-warn">Your timeline is empty. Add the key events (payments, requests to your advocate, replies) in your workspace first so the complaint has dates.</p>
          ) : (
            <ul className="space-y-2">
              {milestones.map((m) => (
                <li key={m.id}>
                  <label className="flex items-start gap-3 rounded-lg border border-line p-3 text-sm">
                    <input type="checkbox" className="mt-1" checked={shared.includes(m.id)} onChange={(e) => setShared(e.target.checked ? [...shared, m.id] : shared.filter((x) => x !== m.id))} />
                    <span>
                      <span className="text-xs text-muted">{m.occurred_on} · {m.kind.replace("_", " ")}</span>
                      <span className="block">{m.raw_text}</span>
                    </span>
                  </label>
                </li>
              ))}
            </ul>
          )}
          {error && <ErrorBox message={error} onRetry={draftPack} />}
          <div className="flex justify-between">
            <Button variant="secondary" onClick={() => setStep(1)}>Back</Button>
            <Button onClick={draftPack} disabled={loading}>{loading ? "Drafting…" : `Draft my complaint (${shared.length} shared)`}</Button>
          </div>
          {loading && <Spinner label="Writing a facts-only draft from your confirmed case…" />}
        </Card>
      )}

      {step === 3 && pack && (
        <>
          <div className="flex flex-wrap items-center gap-2">
            <AiLabel />
            {meta && <ConfidenceBadge level={meta.confidence} />}
            <Badge>Draft: review every line</Badge>
          </div>
          <Disclaimer />

          <Card className="space-y-4">
            <h2 className="font-serif text-lg font-semibold">About the advocate</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <div><Label>Name</Label><Input value={pack.advocate_details.name ?? ""} onChange={(e) => set("advocate_details", { ...pack.advocate_details, name: e.target.value || null })} /></div>
              <div><Label>LSK number</Label><Input value={pack.advocate_details.lsk_number ?? ""} onChange={(e) => set("advocate_details", { ...pack.advocate_details, lsk_number: e.target.value || null })} /></div>
              <div><Label>Firm</Label><Input value={pack.advocate_details.firm ?? ""} onChange={(e) => set("advocate_details", { ...pack.advocate_details, firm: e.target.value || null })} /></div>
            </div>
            <div className="max-w-sm">
              <Label hint="Suggested by AI. Change it if it does not fit.">Category</Label>
              <Select value={pack.suggested_category} onChange={(e) => set("suggested_category", e.target.value as ComplaintPack["suggested_category"])}>
                {COMPLAINT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </Select>
            </div>
          </Card>

          <Card>
            <h2 className="font-serif text-lg font-semibold">What happened, in date order</h2>
            <p className="text-xs text-muted">Facts only, as you state them. Avoid words that accuse; the ACC will look at the facts.</p>
            <ul className="mt-3 space-y-2">
              {pack.chronology.map((c, i) => (
                <li key={i} className="grid gap-2 rounded-lg border border-line p-2 sm:grid-cols-[130px_1fr_auto]">
                  <Input value={c.date} onChange={(e) => set("chronology", pack.chronology.map((x, j) => (j === i ? { ...x, date: e.target.value } : x)))} />
                  <Textarea className="min-h-0" rows={2} value={c.fact} onChange={(e) => set("chronology", pack.chronology.map((x, j) => (j === i ? { ...x, fact: e.target.value } : x)))} />
                  <button aria-label="Remove" className="text-muted hover:text-danger" onClick={() => set("chronology", pack.chronology.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
                </li>
              ))}
            </ul>
            <Button size="sm" variant="ghost" className="mt-2" onClick={() => set("chronology", [...pack.chronology, { date: "", fact: "", milestone_id: null, source: "user_stated" }])}>
              <Plus className="h-4 w-4" /> Add an entry
            </Button>
          </Card>

          <ListEditor title="Issues raised" items={pack.issues_raised} onChange={(v) => set("issues_raised", v)} />
          <ListEditor title="Documents you can provide" items={pack.documents_list} onChange={(v) => set("documents_list", v)} hint="Receipts, messages, letters, agreements. You may be asked for copies." />

          <Card>
            <Label>Outcome you are seeking</Label>
            <Textarea value={pack.outcome_sought} onChange={(e) => set("outcome_sought", e.target.value)} />
          </Card>

          {(pack.missing_information.length > 0 || (meta?.missing_facts.length ?? 0) > 0) && (
            <Card className="border-warn/40 bg-warn-soft/50">
              <p className="font-medium">Information that would make this complaint more complete</p>
              <ul className="mt-1 list-disc pl-5 text-sm">{pack.missing_information.map((m, i) => <li key={i}>{m}</li>)}</ul>
              {meta && <div className="mt-2"><MissingFacts items={meta.missing_facts} /></div>}
            </Card>
          )}

          <Card className="space-y-3">
            <label className="flex items-start gap-2 text-sm">
              <input type="checkbox" className="mt-1" checked={truth} onChange={(e) => setTruth(e.target.checked)} />
              I declare that the information in this complaint is true to the best of my knowledge. I understand ACC staff will see this
              complaint and the {shared.length} timeline entr{shared.length === 1 ? "y" : "ies"} I chose to share.
            </label>
            {error && <ErrorBox message={error} />}
            <div className="flex flex-wrap justify-between gap-2">
              <div className="flex flex-wrap gap-2">
                <Button variant="secondary" onClick={() => setStep(2)}>Change what I share</Button>
                <Button variant="secondary" onClick={saveAndPrint}>Save draft and print</Button>
              </div>
              <Button onClick={submit} disabled={loading || !truth}>{loading ? "Submitting…" : "Submit complaint"}</Button>
            </div>
          </Card>
        </>
      )}
    </div>
  );
}

function ListEditor({ title, items, onChange, hint }: { title: string; items: string[]; onChange: (v: string[]) => void; hint?: string }) {
  return (
    <Card>
      <h2 className="font-serif text-lg font-semibold">{title}</h2>
      {hint && <p className="text-xs text-muted">{hint}</p>}
      <ul className="mt-2 space-y-2">
        {items.map((x, i) => (
          <li key={i} className="flex gap-2">
            <Input value={x} onChange={(e) => onChange(items.map((y, j) => (j === i ? e.target.value : y)))} />
            <button aria-label="Remove" className="text-muted hover:text-danger" onClick={() => onChange(items.filter((_, j) => j !== i))}><Trash2 className="h-4 w-4" /></button>
          </li>
        ))}
      </ul>
      <Button size="sm" variant="ghost" className="mt-2" onClick={() => onChange([...items, ""])}><Plus className="h-4 w-4" /> Add</Button>
    </Card>
  );
}
