"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  CalendarDays, ChevronDown, ClipboardCheck, FileText, Gavel, HelpCircle, Mic, MessageSquare, Plus, Receipt, Scale, Send, Square, StickyNote,
} from "lucide-react";
import { Badge, Button, Card, EmptyState, ErrorBox, Input, Label, Select, Spinner, Textarea } from "@/components/ui";
import { AiLabel, Citations, ConfidenceBadge, Disclaimer, SafetyNotice, type CitationView } from "@/components/ai";
import { AdviceCard, type AnalysisRow } from "@/components/AdviceCard";
import { type StageCode } from "@/lib/config/stages";
import { useT } from "@/components/LangProvider";
import type { MessageKey } from "@/lib/i18n";
import { STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";
import type { Gap } from "@/lib/process-check";
import { api } from "@/lib/fetcher";

type Milestone = {
  id: string;
  occurred_on: string;
  kind: string;
  source: string;
  raw_text: string;
  advocate_advice_text: string | null;
};
type ChatMsg = {
  id: string;
  role: "user" | "assistant";
  content: string;
  citations_json: { citations?: CitationView[]; confidence?: "high" | "medium" | "low"; missing_facts?: string[] } | CitationView[];
};

const KIND_META: Record<string, { label: MessageKey; icon: typeof Gavel }> = {
  event: { label: "kind.event", icon: CalendarDays },
  advocate_advice: { label: "kind.advocate_advice", icon: Scale },
  decision: { label: "kind.decision", icon: Gavel },
  document: { label: "kind.document", icon: FileText },
  payment: { label: "kind.payment", icon: Receipt },
  other: { label: "kind.other", icon: StickyNote },
};

const CHIP_KEYS: MessageKey[] = ["chat.chip1", "chat.chip2", "chat.chip3"];

export default function Workspace(props: {
  caseRow: { id: string; title: string; stage: StageCode; case_type: string; advocate_name: string | null };
  initialMilestones: Milestone[];
  initialAnalyses: AnalysisRow[];
  initialMessages: ChatMsg[];
  complaint: { id: string; status: string; reference_number: string | null } | null;
}) {
  const { caseRow } = props;
  const t = useT();
  const [milestones, setMilestones] = useState(props.initialMilestones);
  const [analyses, setAnalyses] = useState(props.initialAnalyses);
  const [panel, setPanel] = useState<"chat" | "add" | "process" | "analysis">("chat");
  const [activeAnalysis, setActiveAnalysis] = useState<AnalysisRow | null>(null);
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<{ id: string; msg: string } | null>(null);
  const [safety, setSafety] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);

  async function analyse(milestoneId: string) {
    setAnalyzing(milestoneId);
    setAnalysisError(null);
    setPanel("analysis");
    setActiveAnalysis(null);
    try {
      const res = await api<{ analysis: AnalysisRow }>(`/api/cases/${caseRow.id}/analyze`, { method: "POST", json: { milestone_id: milestoneId } });
      setAnalyses((a) => [res.analysis, ...a]);
      setActiveAnalysis(res.analysis);
    } catch (e) {
      setAnalysisError({ id: milestoneId, msg: (e as Error).message });
    } finally {
      setAnalyzing(null);
    }
  }

  if (safety) return <SafetyNotice onContinue={() => setSafety(false)} />;

  const filed = props.complaint && props.complaint.status !== "draft";

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs uppercase tracking-wide text-muted">{t(`caseType.${caseRow.case_type}` as MessageKey)} · {t(`stage.${caseRow.stage}.name`)}</p>
          <h1 className="font-serif text-2xl font-semibold sm:text-3xl">{caseRow.title}</h1>
        </div>
        <div className="flex flex-wrap gap-2 text-sm">
          <Link href={`/cases/${caseRow.id}/summary`} className="rounded-lg border border-line bg-card px-3 py-1.5 hover:bg-paper">{t("ws.summary")}</Link>
          <Link href={`/cases/${caseRow.id}/stage-form`} className="rounded-lg border border-line bg-card px-3 py-1.5 hover:bg-paper">{t("ws.stageAnswers")}</Link>
        </div>
      </div>

      {filed && (
        <Link href={`/cases/${caseRow.id}/complaint`} className="block rounded-lg border border-brand/30 bg-brand-soft px-4 py-2 text-sm">
          Complaint <strong>{props.complaint!.reference_number}</strong>: {STATUS_LABELS[props.complaint!.status as ComplaintStatus]}. View status →
        </Link>
      )}

      <div className="grid gap-4 lg:grid-cols-[300px_1fr_220px]">
        {/* Timeline */}
        <section className="order-2 lg:order-1">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{t("ws.timeline")}</h2>
          {milestones.length === 0 ? (
            <EmptyState title={t("ws.noEntries")}>{t("ws.noEntriesText")}</EmptyState>
          ) : (
            <ol className="space-y-2">
              {milestones.map((m) => (
                <TimelineItem
                  key={m.id}
                  m={m}
                  analyses={analyses.filter((a) => a.milestone_id === m.id)}
                  analyzing={analyzing === m.id}
                  onAnalyse={() => analyse(m.id)}
                  onOpenAnalysis={(a) => {
                    setActiveAnalysis(a);
                    setPanel("analysis");
                  }}
                />
              ))}
            </ol>
          )}
        </section>

        {/* Centre */}
        <section className="order-1 min-w-0 lg:order-2">
          <div className="mb-3 flex gap-1 overflow-x-auto rounded-lg bg-card p-1 ring-1 ring-line lg:hidden">
            {(["chat", "add", "process"] as const).map((p) => (
              <button key={p} onClick={() => setPanel(p)} className={clsx("flex-1 whitespace-nowrap rounded-md px-3 py-1.5 text-sm", panel === p ? "bg-brand text-on-brand" : "text-muted")}>
                {p === "chat" ? t("ws.tabAsk") : p === "add" ? t("ws.tabAdd") : t("ws.tabProcess")}
              </button>
            ))}
          </div>
          {panel === "chat" && <Chat caseId={caseRow.id} initial={props.initialMessages} prefill={chatPrefill} onPrefillUsed={() => setChatPrefill(null)} onSafety={() => setSafety(true)} />}
          {panel === "add" && (
            <AddMilestone
              caseId={caseRow.id}
              onSafety={() => setSafety(true)}
              onSaved={(m, analyseNow) => {
                setMilestones((ms) => [m, ...ms].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)));
                if (analyseNow) analyse(m.id);
                else setPanel("chat");
              }}
            />
          )}
          {panel === "process" && <ProcessCheck caseId={caseRow.id} onAsk={(q) => { setChatPrefill(q); setPanel("chat"); }} />}
          {panel === "analysis" && (
            <div className="space-y-3">
              <button className="text-sm text-brand" onClick={() => setPanel("chat")}>{t("ws.backToChat")}</button>
              {analyzing && <Card><Spinner label={t("ws.analysingLong")} /></Card>}
              {analysisError && <ErrorBox message={analysisError.msg} onRetry={() => analyse(analysisError.id)} />}
              {activeAnalysis && <AdviceCard a={activeAnalysis} />}
            </div>
          )}
        </section>

        {/* Actions */}
        <aside className="order-3 hidden lg:block">
          <h2 className="mb-2 text-sm font-semibold uppercase tracking-wide text-muted">{t("ws.actions")}</h2>
          <div className="flex flex-col gap-2">
            <ActionBtn icon={Plus} label={t("ws.addMilestone")} onClick={() => setPanel("add")} active={panel === "add"} />
            <ActionBtn icon={Scale} label={t("ws.checkAdvice")} onClick={() => setPanel("add")} hint={t("ws.checkAdviceHint")} />
            <ActionBtn icon={HelpCircle} label={t("ws.questionsToAsk")} onClick={() => { setChatPrefill(t("chat.chip1")); setPanel("chat"); }} />
            <ActionBtn icon={ClipboardCheck} label={t("ws.processCheck")} onClick={() => setPanel("process")} active={panel === "process"} />
            <ActionBtn icon={MessageSquare} label={t("ws.askQuestion")} onClick={() => setPanel("chat")} active={panel === "chat"} />
            <Link href={`/cases/${caseRow.id}/complaint`} className={clsx("mt-2 rounded-lg border px-3 py-2 text-sm", caseRow.stage === "S6" ? "border-accent bg-accent-soft text-accent" : "border-line bg-card text-muted hover:text-ink")}>
              {filed ? t("ws.viewComplaint") : t("ws.prepareComplaint")}
              {caseRow.stage === "S6" && !filed && <span className="mt-0.5 block text-xs">{t("ws.recommended")}</span>}
            </Link>
          </div>
        </aside>
      </div>
      <div className="lg:hidden">
        <Link href={`/cases/${caseRow.id}/complaint`} className="block rounded-lg border border-line bg-card px-3 py-2 text-center text-sm">
          {filed ? t("ws.viewComplaint") : t("ws.prepareComplaint")}
        </Link>
      </div>
    </div>
  );
}

function ActionBtn({ icon: Icon, label, onClick, active, hint }: { icon: typeof Plus; label: string; onClick: () => void; active?: boolean; hint?: string }) {
  return (
    <button onClick={onClick} title={hint} className={clsx("flex items-center gap-2 rounded-lg border px-3 py-2 text-left text-sm transition", active ? "border-brand bg-brand-soft text-brand" : "border-line bg-card hover:border-brand/50")}>
      <Icon className="h-4 w-4 shrink-0" /> {label}
    </button>
  );
}

function TimelineItem({ m, analyses, analyzing, onAnalyse, onOpenAnalysis }: { m: Milestone; analyses: AnalysisRow[]; analyzing: boolean; onAnalyse: () => void; onOpenAnalysis: (a: AnalysisRow) => void }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const meta = KIND_META[m.kind] ?? KIND_META.other;
  const Icon = meta.icon;
  const isAdvice = m.kind === "advocate_advice" || m.kind === "decision" || !!m.advocate_advice_text;
  return (
    <li className="rounded-lg border border-line bg-card p-3">
      <button className="flex w-full items-start gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
        <Icon className="mt-0.5 h-4 w-4 shrink-0 text-brand" />
        <span className="min-w-0 flex-1">
          <span className="flex items-center gap-2 text-xs text-muted">
            {new Date(m.occurred_on).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" })} · {t(meta.label)}
            {m.source === "audio" && <Mic className="h-3 w-3" />}
          </span>
          <span className={clsx("block text-sm", !open && "line-clamp-2")}>{m.raw_text}</span>
        </span>
        <ChevronDown className={clsx("h-4 w-4 shrink-0 text-muted transition", open && "rotate-180")} />
      </button>
      {open && (
        <div className="mt-2 space-y-2 pl-6 text-sm">
          {m.advocate_advice_text && (
            <p className="rounded-md bg-paper p-2"><span className="font-medium">{t("ws.advocateAdvised")}</span> {m.advocate_advice_text}</p>
          )}
          {analyses.map((a) => (
            <button key={a.id} onClick={() => onOpenAnalysis(a)} className="block text-brand underline">
              {t("ws.viewCheck")} ({new Date(a.created_at).toLocaleDateString("en-KE")})
            </button>
          ))}
        </div>
      )}
      {isAdvice && (
        <Button size="sm" variant="ghost" className="mt-1 w-full" onClick={onAnalyse} disabled={analyzing}>
          {analyzing ? t("ws.analysing") : analyses.length ? t("ws.analyseAgain") : t("ws.analyse")}
        </Button>
      )}
    </li>
  );
}

function citationsOf(m: ChatMsg) {
  const c = m.citations_json;
  if (Array.isArray(c)) return { citations: c };
  return c ?? {};
}

function Chat({ caseId, initial, prefill, onPrefillUsed, onSafety }: { caseId: string; initial: ChatMsg[]; prefill: string | null; onPrefillUsed: () => void; onSafety: () => void }) {
  const [messages, setMessages] = useState(initial);
  const t = useT();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (prefill) {
      setText(prefill);
      onPrefillUsed();
    }
  }, [prefill, onPrefillUsed]);
  useEffect(() => endRef.current?.scrollIntoView({ behavior: "smooth", block: "nearest" }), [messages.length]);

  async function send(msg = text) {
    if (!msg.trim()) return;
    setSending(true);
    setError(null);
    const optimistic: ChatMsg = { id: `tmp-${Date.now()}`, role: "user", content: msg, citations_json: [] };
    setMessages((m) => [...m, optimistic]);
    setText("");
    try {
      const res = await api<{ messages?: ChatMsg[]; safety?: boolean }>(`/api/cases/${caseId}/chat`, { method: "POST", json: { message: msg } });
      if (res.safety) {
        onSafety();
        return;
      }
      setMessages((m) => [...m.filter((x) => x.id !== optimistic.id), ...[...(res.messages ?? [])].sort((a, b) => (a.role === "user" ? 0 : 1) - (b.role === "user" ? 0 : 1))]);
    } catch (e) {
      setMessages((m) => m.filter((x) => x.id !== optimistic.id));
      setText(msg);
      setError((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  return (
    <Card className="flex min-h-[28rem] flex-col p-0">
      <div className="flex items-center justify-between border-b border-line px-4 py-2">
        <p className="text-sm font-medium">{t("chat.title")}</p>
        <AiLabel />
      </div>
      <div className="flex-1 space-y-3 overflow-y-auto p-4" style={{ maxHeight: "60vh" }}>
        {messages.length === 0 && (
          <p className="text-sm text-muted">{t("chat.empty")}</p>
        )}
        {messages.map((m) => {
          const meta = citationsOf(m);
          return (
            <div key={m.id} className={clsx("max-w-[90%] rounded-xl px-3 py-2 text-sm", m.role === "user" ? "ml-auto bg-brand text-on-brand" : "bg-paper")}>
              <p className="whitespace-pre-wrap">{m.content}</p>
              {m.role === "assistant" && (
                <div className="mt-2 space-y-2 border-t border-line pt-2">
                  {meta.confidence && <ConfidenceBadge level={meta.confidence} />}
                  <Citations items={meta.citations ?? []} />
                  {!!meta.missing_facts?.length && <p className="text-xs text-muted">{t("chat.wouldHelp")} {meta.missing_facts.join("; ")}</p>}
                </div>
              )}
            </div>
          );
        })}
        {sending && <Spinner label={t("chat.thinking")} />}
        <div ref={endRef} />
      </div>
      <div className="space-y-2 border-t border-line p-3">
        <div className="flex flex-wrap gap-1.5">
          {CHIP_KEYS.map((k) => t(k)).map((c) => (
            <button key={c} onClick={() => (c.endsWith(": ") ? setText(c) : send(c))} disabled={sending} className="rounded-full border border-line bg-white px-3 py-1 text-xs hover:border-brand">
              {c.replace(": ", "…")}
            </button>
          ))}
        </div>
        {error && <ErrorBox message={error} onRetry={() => send()} />}
        <form onSubmit={(e) => { e.preventDefault(); send(); }} className="flex gap-2">
          <Input value={text} onChange={(e) => setText(e.target.value)} placeholder={t("chat.placeholder")} maxLength={3000} />
          <Button type="submit" disabled={sending || !text.trim()} aria-label="Send"><Send className="h-4 w-4" /></Button>
        </form>
        <Disclaimer compact />
      </div>
    </Card>
  );
}

function AddMilestone({ caseId, onSaved, onSafety }: { caseId: string; onSaved: (m: Milestone, analyseNow: boolean) => void; onSafety: () => void }) {
  const today = new Date().toISOString().slice(0, 10);
  const t = useT();
  const [f, setF] = useState({ occurred_on: today, kind: "event", raw_text: "", advocate_advice_text: "" });
  const [source, setSource] = useState<"text" | "audio">("text");
  const [transcriptConfirmed, setTranscriptConfirmed] = useState(false);
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState<Milestone | null>(null);
  const recRef = useRef<MediaRecorder | null>(null);

  async function startRecording() {
    setError(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream);
      const chunks: Blob[] = [];
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" });
        setTranscribing(true);
        try {
          const fd = new FormData();
          fd.append("audio", new File([blob], "clip.webm", { type: blob.type }));
          const res = await api<{ transcript: string }>("/api/transcribe", { method: "POST", body: fd });
          setF((x) => ({ ...x, raw_text: res.transcript }));
          setSource("audio");
          setTranscriptConfirmed(false);
        } catch (e) {
          setError((e as Error).message);
        } finally {
          setTranscribing(false);
        }
      };
      rec.start();
      recRef.current = rec;
      setRecording(true);
    } catch {
      setError("Could not use the microphone. You can type instead.");
    }
  }
  function stopRecording() {
    recRef.current?.stop();
    setRecording(false);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (source === "audio" && !transcriptConfirmed) return setError("Please read the transcript, correct it if needed, and tick to confirm.");
    setSaving(true);
    setError(null);
    try {
      const res = await api<{ milestone?: Milestone; safety?: boolean }>(`/api/cases/${caseId}/milestones`, {
        method: "POST",
        json: { ...f, source, transcript_confirmed: source === "text" ? true : transcriptConfirmed, advocate_advice_text: f.advocate_advice_text || null },
      });
      if (res.safety) return onSafety();
      setSaved(res.milestone!);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setSaving(false);
    }
  }

  if (saved) {
    const isAdvice = saved.kind === "advocate_advice" || saved.kind === "decision" || !!saved.advocate_advice_text;
    return (
      <Card className="space-y-3">
        <p className="font-medium">{t("add.saved")}</p>
        <div className="flex flex-wrap gap-2">
          {isAdvice && <Button onClick={() => onSaved(saved, true)}>{t("ws.analyse")}</Button>}
          <Button variant="secondary" onClick={() => onSaved(saved, false)}>{t("add.done")}</Button>
        </div>
      </Card>
    );
  }

  return (
    <Card>
      <h2 className="font-serif text-lg font-semibold">{t("add.title")}</h2>
      <form onSubmit={save} className="mt-3 space-y-4">
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="m_date">{t("add.date")}</Label>
            <Input id="m_date" type="date" required max={today} value={f.occurred_on} onChange={(e) => setF({ ...f, occurred_on: e.target.value })} />
          </div>
          <div>
            <Label htmlFor="m_kind">{t("add.kind")}</Label>
            <Select id="m_kind" value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>
              {Object.entries(KIND_META).map(([k, v]) => <option key={k} value={k}>{t(v.label)}</option>)}
            </Select>
          </div>
        </div>
        <div>
          <div className="mb-1 flex items-center justify-between">
            <Label htmlFor="m_text">{t("add.what")}</Label>
            {!recording ? (
              <Button type="button" size="sm" variant="ghost" onClick={startRecording} disabled={transcribing}><Mic className="h-4 w-4" /> {t("add.record")}</Button>
            ) : (
              <Button type="button" size="sm" variant="danger" onClick={stopRecording}><Square className="h-3 w-3" /> {t("add.stop")}</Button>
            )}
          </div>
          {transcribing && <Spinner label={t("add.transcribing")} />}
          <Textarea id="m_text" required rows={4} value={f.raw_text} onChange={(e) => { setF({ ...f, raw_text: e.target.value }); }} />
          {source === "audio" && (
            <label className="mt-2 flex items-start gap-2 rounded-lg bg-warn-soft p-2 text-sm text-warn">
              <input type="checkbox" className="mt-1" checked={transcriptConfirmed} onChange={(e) => setTranscriptConfirmed(e.target.checked)} />
              {t("add.confirmTranscript")}
            </label>
          )}
        </div>
        <div>
          <Label htmlFor="m_adv" hint={t("add.adviceHint")}>{t("add.advice")}</Label>
          <Textarea id="m_adv" rows={3} value={f.advocate_advice_text} onChange={(e) => setF({ ...f, advocate_advice_text: e.target.value })} />
        </div>
        {error && <ErrorBox message={error} />}
        <div className="flex justify-end">
          <Button type="submit" disabled={saving || recording || transcribing}>{saving ? t("intake.saving") : t("add.save")}</Button>
        </div>
      </form>
    </Card>
  );
}

function ProcessCheck({ caseId, onAsk }: { caseId: string; onAsk: (q: string) => void }) {
  const [gaps, setGaps] = useState<Gap[] | null>(null);
  const t = useT();
  const [error, setError] = useState<string | null>(null);
  const load = () => {
    setError(null);
    api<{ gaps: Gap[] }>(`/api/cases/${caseId}/process-check`).then((r) => setGaps(r.gaps)).catch((e) => setError(e.message));
  };
  useEffect(load, [caseId]);

  return (
    <Card>
      <div className="flex items-center justify-between">
        <h2 className="font-serif text-lg font-semibold">{t("pc.title")}</h2>
        <Badge>{t("pc.badge")}</Badge>
      </div>
      <p className="mt-1 text-xs text-muted">{t("pc.desc")}</p>
      {error && <div className="mt-3"><ErrorBox message={error} onRetry={load} /></div>}
      {!gaps && !error && <div className="mt-3"><Spinner /></div>}
      {gaps && gaps.length === 0 && <p className="mt-4 text-sm">{t("pc.none")}</p>}
      {gaps && gaps.length > 0 && (
        <ul className="mt-4 space-y-3">
          {gaps.map((g) => (
            <li key={g.id} className="rounded-lg border border-line p-3">
              <p className="font-medium">{g.title}</p>
              <p className="text-sm text-muted">{g.detail}</p>
              <p className="mt-2 rounded-md bg-paper p-2 text-sm">“{g.suggested_question}”</p>
              <button className="mt-1 text-xs text-brand underline" onClick={() => onAsk(`Help me prepare to ask: ${g.suggested_question}`)}>{t("pc.discuss")}</button>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
