"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import {
  ArrowUp, CalendarDays, ChevronDown, ClipboardCheck, FileText, Gavel, Mic, MessageSquare, MoreHorizontal, Plus, Receipt, Scale, Square, StickyNote,
} from "lucide-react";
import { Badge, Breadcrumbs, Button, Card, EmptyState, ErrorBox, Input, Label, Select, Spinner, Textarea } from "@/components/ui";
import { AiLabel, CitationChips, ConfidenceBadge, Disclaimer, SafetyNotice, type CitationView } from "@/components/ai";
import { JourneyBar } from "@/components/JourneyBar";
import { Markdown } from "@/components/Markdown";
import { StagedProgress } from "@/components/Progress";
import { useToast } from "@/components/Toast";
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

const CHIP_KEYS: MessageKey[] = ["chat.chip1", "chat.chip2", "chat.chip4", "chat.chip3"];

export default function Workspace(props: {
  caseRow: { id: string; title: string; stage: StageCode; case_type: string; advocate_name: string | null };
  initialMilestones: Milestone[];
  initialAnalyses: AnalysisRow[];
  initialMessages: ChatMsg[];
  complaint: { id: string; status: string; reference_number: string | null } | null;
}) {
  const { caseRow } = props;
  const t = useT();
  const toast = useToast();
  const [milestones, setMilestones] = useState(props.initialMilestones);
  const [analyses, setAnalyses] = useState(props.initialAnalyses);
  const [view, setView] = useState<View>("chat");
  // On phones the timeline is its own tab; on larger screens it is always visible on the left.
  const [mobileTimeline, setMobileTimeline] = useState(false);
  const [activeAnalysis, setActiveAnalysis] = useState<AnalysisRow | null>(null);
  const [analyzing, setAnalyzing] = useState<string | null>(null);
  const [analysisError, setAnalysisError] = useState<{ id: string; msg: string } | null>(null);
  const [safety, setSafety] = useState(false);
  // After "continue" on the safety screen, the trained classifier alone no longer stops this person.
  const [safetyAck, setSafetyAck] = useState(false);
  const [chatPrefill, setChatPrefill] = useState<string | null>(null);

  function go(v: View) {
    setView(v);
    setMobileTimeline(false);
  }

  async function analyse(milestoneId: string) {
    setAnalyzing(milestoneId);
    setAnalysisError(null);
    go("checks");
    setActiveAnalysis(null);
    try {
      const res = await api<{ analysis: AnalysisRow }>(`/api/cases/${caseRow.id}/analyze`, { method: "POST", json: { milestone_id: milestoneId } });
      setAnalyses((a) => [res.analysis, ...a]);
      setActiveAnalysis(res.analysis);
      toast(t("toast.checkReady"));
    } catch (e) {
      setAnalysisError({ id: milestoneId, msg: (e as Error).message });
    } finally {
      setAnalyzing(null);
    }
  }

  if (safety)
    return (
      <SafetyNotice
        onContinue={() => {
          setSafety(false);
          setSafetyAck(true);
        }}
      />
    );

  const filed = props.complaint && props.complaint.status !== "draft";
  const adviceEntries = milestones.filter((m) => m.kind === "advocate_advice" || m.kind === "decision" || !!m.advocate_advice_text);
  const complaintHref = `/cases/${caseRow.id}/complaint`;
  const milestoneDate = (id: string | null) => {
    const m = milestones.find((x) => x.id === id);
    return m ? fmtDate(m.occurred_on) : "";
  };

  const tabs: { id: View; label: string; icon: typeof Gavel; count?: number }[] = [
    { id: "chat", label: t("ws.tabAsk"), icon: MessageSquare },
    { id: "checks", label: t("ws.tabChecks"), icon: Scale, count: analyses.length },
    { id: "gaps", label: t("ws.tabGaps"), icon: ClipboardCheck },
  ];

  return (
    <div className="space-y-5 pb-24 lg:pb-0">
      <div>
        <Breadcrumbs items={[{ label: t("nav.myCases"), href: "/cases" }, { label: caseRow.title }]} />
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <p className="text-xs uppercase tracking-wide text-muted">{t(`caseType.${caseRow.case_type}` as MessageKey)}</p>
            <h1 className="font-serif text-2xl font-semibold tracking-tight sm:text-3xl">{caseRow.title}</h1>
          </div>
          <MoreMenu
            label={t("ws.more")}
            items={[
              { href: `/cases/${caseRow.id}/summary`, label: t("ws.summary") },
              { href: `/cases/${caseRow.id}/stage-form`, label: t("ws.stageAnswers") },
              { href: complaintHref, label: filed ? t("ws.viewComplaint") : t("ws.prepareComplaint") },
            ]}
          />
        </div>
      </div>

      <JourneyBar stage={caseRow.stage} />

      {filed ? (
        <Link href={complaintHref} className="flex items-center justify-between gap-3 rounded-xl bg-brand-soft px-4 py-3 text-sm text-ink ring-1 ring-brand/20 hover:ring-brand/40">
          <span>
            Complaint <strong className="tabular">{props.complaint!.reference_number}</strong>: {STATUS_LABELS[props.complaint!.status as ComplaintStatus]}
          </span>
          <span className="shrink-0 font-medium text-brand">View status →</span>
        </Link>
      ) : (
        caseRow.stage === "S6" && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-accent-soft px-4 py-3 text-sm ring-1 ring-accent/30">
            <span className="max-w-prose text-ink">{t("ws.complaintBanner")}</span>
            <Link href={complaintHref} className="shrink-0 rounded-lg bg-card px-3 py-2 font-medium text-accent ring-1 ring-accent/40 hover:bg-paper">
              {t("ws.prepareComplaint")} →
            </Link>
          </div>
        )
      )}

      <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
        {/* Timeline */}
        <section aria-labelledby="tl-h" className={clsx("lg:block", mobileTimeline ? "block" : "hidden")}>
          <div className="mb-3 flex items-center justify-between">
            <h2 id="tl-h" className="text-sm font-semibold text-ink">
              {t("ws.timeline")} <span className="font-normal text-muted tabular">· {milestones.length}</span>
            </h2>
          </div>
          <Button className="mb-4 w-full" onClick={() => go("add")}>
            <Plus className="h-4 w-4" aria-hidden /> {t("ws.addWhatHappened")}
          </Button>
          {milestones.length === 0 ? (
            <EmptyState title={t("ws.noEntries")}>{t("ws.noEntriesText")}</EmptyState>
          ) : (
            <ol className="relative space-y-3 before:absolute before:bottom-2 before:left-[11px] before:top-2 before:w-px before:bg-line">
              {milestones.map((m) => (
                <TimelineItem
                  key={m.id}
                  m={m}
                  analyses={analyses.filter((a) => a.milestone_id === m.id)}
                  analyzing={analyzing === m.id}
                  onAnalyse={() => analyse(m.id)}
                  onOpenAnalysis={(a) => {
                    setActiveAnalysis(a);
                    go("checks");
                  }}
                />
              ))}
            </ol>
          )}
        </section>

        {/* Main area */}
        <section className={clsx("min-w-0 lg:block", mobileTimeline ? "hidden" : "block")}>
          {view !== "add" && (
            <div role="tablist" aria-label={t("ws.actions")} className="mb-4 hidden gap-6 border-b border-line lg:flex">
              {tabs.map((tb) => (
                <button
                  key={tb.id}
                  role="tab"
                  aria-selected={view === tb.id}
                  onClick={() => go(tb.id)}
                  className={clsx(
                    "-mb-px flex items-center gap-2 border-b-2 px-1 pb-2.5 text-sm transition",
                    view === tb.id ? "border-brand font-semibold text-ink" : "border-transparent text-muted hover:text-ink",
                  )}
                >
                  {tb.label}
                  {!!tb.count && <span className="rounded-full bg-paper px-1.5 text-xs text-muted ring-1 ring-line tabular">{tb.count}</span>}
                </button>
              ))}
            </div>
          )}

          {view === "chat" && (
            <Chat caseId={caseRow.id} initial={props.initialMessages} prefill={chatPrefill} onPrefillUsed={() => setChatPrefill(null)} onSafety={() => setSafety(true)} safetyAck={safetyAck} />
          )}
          {view === "add" && (
            <AddMilestone
              safetyAck={safetyAck}
              caseId={caseRow.id}
              onCancel={() => go("chat")}
              onSafety={() => setSafety(true)}
              onSaved={(m, analyseNow) => {
                setMilestones((ms) => [m, ...ms].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)));
                if (analyseNow) analyse(m.id);
                else {
                  toast(t("toast.savedTimeline"));
                  go("chat");
                }
              }}
            />
          )}
          {view === "gaps" && <ProcessCheck caseId={caseRow.id} onAsk={(q) => { setChatPrefill(q); go("chat"); }} />}
          {view === "checks" && (
            <div className="space-y-3">
              {analyzing && (
                <Card>
                  <StagedProgress steps={[t("ws.checkStep1"), t("ws.checkStep2"), t("ws.checkStep3"), t("ws.checkStep4")]} every={6000} />
                </Card>
              )}
              {analysisError && <ErrorBox message={analysisError.msg} onRetry={() => analyse(analysisError.id)} retryLabel={t("common.tryAgain")} />}
              {activeAnalysis ? (
                <>
                  {analyses.length > 1 && (
                    <button className="text-sm font-medium text-brand hover:underline" onClick={() => setActiveAnalysis(null)}>
                      ← {t("ws.tabChecks")}
                    </button>
                  )}
                  <AdviceCard a={activeAnalysis} />
                </>
              ) : (
                !analyzing &&
                (analyses.length === 0 ? (
                  // No checks yet: instead of an empty card, offer what the person needs next —
                  // any advice already on the timeline to analyse, and the add-entry form
                  // (set to "Advocate advice") to record new advice and check it.
                  <div className="space-y-4">
                    {adviceEntries.length > 0 && (
                      <Card className="space-y-3">
                        <h2 className="font-serif text-lg font-semibold">{t("ws.adviceOnTimeline")}</h2>
                        <ul className="space-y-2">
                          {adviceEntries.map((m) => (
                            <li key={m.id} className="flex flex-wrap items-center justify-between gap-3 rounded-xl bg-paper p-3 text-sm ring-1 ring-line">
                              <span className="min-w-0 flex-1">
                                <span className="block text-xs text-muted tabular">{fmtDate(m.occurred_on)}</span>
                                <span className="line-clamp-2">{m.advocate_advice_text || m.raw_text}</span>
                              </span>
                              <Button size="sm" onClick={() => analyse(m.id)}>
                                <Scale className="h-4 w-4" aria-hidden /> {t("ws.analyse")}
                              </Button>
                            </li>
                          ))}
                        </ul>
                      </Card>
                    )}
                    <p className="text-sm text-muted">{t("ws.checksFormIntro")}</p>
                    <AddMilestone
                      safetyAck={safetyAck}
                      key={`checks-form-${milestones.length}`}
                      caseId={caseRow.id}
                      initialKind="advocate_advice"
                      onCancel={() => go("chat")}
                      onSafety={() => setSafety(true)}
                      onSaved={(m, analyseNow) => {
                        setMilestones((ms) => [m, ...ms].sort((a, b) => b.occurred_on.localeCompare(a.occurred_on)));
                        if (analyseNow) analyse(m.id);
                        else toast(t("toast.savedTimeline"));
                      }}
                    />
                  </div>
                ) : (
                  <ul className="space-y-2">
                    {analyses.map((a) => (
                      <li key={a.id}>
                        <button
                          onClick={() => setActiveAnalysis(a)}
                          className="block w-full rounded-xl bg-card p-4 text-left ring-1 ring-line/80 transition hover:ring-brand/50"
                        >
                          <span className="flex items-center justify-between gap-2 text-xs text-muted">
                            <span>{t("ws.checkFor", { date: milestoneDate(a.milestone_id) || fmtDate(a.created_at) })}</span>
                            <ConfidenceBadge level={a.confidence} />
                          </span>
                          <span className="mt-1 line-clamp-2 block text-sm text-ink">{a.output_json.meaning}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                ))
              )}
            </div>
          )}
        </section>
      </div>

      {/* Phones: bottom tab bar, the standard mobile navigation pattern. */}
      <nav aria-label={t("ws.actions")} className="no-print fixed inset-x-0 bottom-0 z-40 border-t border-line bg-card/95 pb-[env(safe-area-inset-bottom)] backdrop-blur lg:hidden">
        <div className="mx-auto grid max-w-md grid-cols-4">
          {[{ id: "timeline" as const, label: t("ws.tabTimeline"), icon: CalendarDays }, ...tabs].map((tb) => {
            const active = tb.id === "timeline" ? mobileTimeline : !mobileTimeline && view === tb.id;
            const Icon = tb.icon;
            return (
              <button
                key={tb.id}
                onClick={() => (tb.id === "timeline" ? setMobileTimeline(true) : go(tb.id))}
                aria-current={active ? "page" : undefined}
                className={clsx("flex min-h-14 flex-col items-center justify-center gap-0.5 text-[11px]", active ? "font-semibold text-brand" : "text-muted")}
              >
                <Icon className="h-5 w-5" aria-hidden />
                <span className="max-w-full truncate px-1">{tb.label}</span>
              </button>
            );
          })}
        </div>
      </nav>
    </div>
  );
}

type View = "chat" | "add" | "gaps" | "checks";

function fmtDate(d: string) {
  return new Date(d).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" });
}

/** A small "More" menu for secondary actions, built on <details> so it works without JavaScript. */
function MoreMenu({ label, items }: { label: string; items: { href: string; label: string }[] }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) ref.current.open = false;
    };
    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape" && ref.current) ref.current.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", esc);
    };
  }, []);
  return (
    <details ref={ref} className="relative shrink-0">
      <summary className="flex min-h-10 cursor-pointer list-none items-center gap-1 rounded-lg px-3 text-sm text-ink ring-1 ring-line hover:bg-card [&::-webkit-details-marker]:hidden">
        <MoreHorizontal className="h-4 w-4" aria-hidden /> {label}
      </summary>
      <div className="absolute right-0 z-20 mt-1 w-56 overflow-hidden rounded-xl bg-card py-1 shadow-lg ring-1 ring-line">
        {items.map((it) => (
          <Link key={it.href} href={it.href} className="block px-4 py-2.5 text-sm hover:bg-paper">
            {it.label}
          </Link>
        ))}
      </div>
    </details>
  );
}

function TimelineItem({ m, analyses, analyzing, onAnalyse, onOpenAnalysis }: { m: Milestone; analyses: AnalysisRow[]; analyzing: boolean; onAnalyse: () => void; onOpenAnalysis: (a: AnalysisRow) => void }) {
  const [open, setOpen] = useState(false);
  const t = useT();
  const meta = KIND_META[m.kind] ?? KIND_META.other;
  const Icon = meta.icon;
  const isAdvice = m.kind === "advocate_advice" || m.kind === "decision" || !!m.advocate_advice_text;
  return (
    <li className="relative pl-9">
      <span className="absolute left-0 top-3 grid h-6 w-6 place-items-center rounded-full bg-card text-brand ring-1 ring-line">
        <Icon className="h-3.5 w-3.5" aria-hidden />
      </span>
      <div className="rounded-xl bg-card p-3 ring-1 ring-line/80">
        <button className="flex w-full items-start gap-2 text-left" onClick={() => setOpen(!open)} aria-expanded={open}>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5 text-xs text-muted">
              <span className="tabular">{fmtDate(m.occurred_on)}</span> · {t(meta.label)}
              {m.source === "audio" && <Mic className="h-3 w-3" aria-label="Recorded" />}
            </span>
            <span className={clsx("mt-0.5 block text-sm text-ink", !open && "line-clamp-2")}>{m.raw_text}</span>
          </span>
          <ChevronDown className={clsx("mt-1 h-4 w-4 shrink-0 text-muted transition", open && "rotate-180")} aria-hidden />
        </button>
        {open && (
          <div className="mt-2 space-y-2 text-sm">
            {m.advocate_advice_text && (
              <p className="rounded-lg bg-paper p-2"><span className="font-medium">{t("ws.advocateAdvised")}</span> {m.advocate_advice_text}</p>
            )}
            {analyses.map((a) => (
              <button key={a.id} onClick={() => onOpenAnalysis(a)} className="block text-brand underline underline-offset-2">
                {t("ws.viewCheck")} ({fmtDate(a.created_at)})
              </button>
            ))}
          </div>
        )}
        {isAdvice && (
          <button
            className="mt-2 inline-flex items-center gap-1.5 rounded-md text-sm font-medium text-brand hover:underline disabled:text-muted disabled:no-underline"
            onClick={onAnalyse}
            disabled={analyzing}
          >
            <Scale className="h-3.5 w-3.5" aria-hidden />
            {analyzing ? t("ws.analysing") : analyses.length ? t("ws.analyseAgain") : t("ws.analyse")}
          </button>
        )}
      </div>
    </li>
  );
}

function citationsOf(m: ChatMsg) {
  const c = m.citations_json;
  if (Array.isArray(c)) return { citations: c };
  return c ?? {};
}

function Chat({ caseId, initial, prefill, onPrefillUsed, onSafety, safetyAck = false }: { caseId: string; initial: ChatMsg[]; prefill: string | null; onPrefillUsed: () => void; onSafety: () => void; safetyAck?: boolean }) {
  const [messages, setMessages] = useState(initial);
  const t = useT();
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const abortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (prefill) {
      setText(prefill);
      onPrefillUsed();
      inputRef.current?.focus();
    }
  }, [prefill, onPrefillUsed]);

  // Keep the newest message in view.
  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: "smooth" });
  }, [messages.length, sending]);

  // The box grows with what you type, up to about 8 lines, then scrolls.
  useEffect(() => {
    const el = inputRef.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight, 200)}px`;
  }, [text]);

  async function send(msg = text) {
    if (!msg.trim() || sending) return;
    setSending(true);
    setError(null);
    setNotice(null);
    const optimistic: ChatMsg = { id: `tmp-${Date.now()}`, role: "user", content: msg, citations_json: [] };
    setMessages((m) => [...m, optimistic]);
    setText("");
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    try {
      const res = await api<{ messages?: ChatMsg[]; safety?: boolean }>(`/api/cases/${caseId}/chat`, { method: "POST", json: { message: msg, safety_ack: safetyAck }, signal: ctrl.signal });
      if (res.safety && !res.messages) {
        onSafety();
        return;
      }
      setMessages((m) => [...m.filter((x) => x.id !== optimistic.id), ...[...(res.messages ?? [])].sort((a, b) => (a.role === "user" ? 0 : 1) - (b.role === "user" ? 0 : 1))]);
      // The assistant flagged distress in a message the pattern screen let through.
      if (res.safety) onSafety();
    } catch (e) {
      if (ctrl.signal.aborted) {
        setNotice(t("chat.stopped"));
      } else {
        setMessages((m) => m.filter((x) => x.id !== optimistic.id));
        setText(msg);
        setError((e as Error).message);
      }
    } finally {
      abortRef.current = null;
      setSending(false);
      inputRef.current?.focus();
    }
  }

  function stop() {
    abortRef.current?.abort();
  }

  function onKeyDown(e: React.KeyboardEvent<HTMLTextAreaElement>) {
    // Enter sends, Shift+Enter adds a new line. Do not send while composing (e.g. IME input).
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      send();
    }
  }

  const chips = CHIP_KEYS.map((k) => t(k));

  return (
    <div className="flex h-[calc(100dvh-21rem)] min-h-[24rem] flex-col overflow-hidden rounded-2xl bg-card ring-1 ring-line/80 lg:h-[calc(100dvh-20rem)]">
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-6 sm:px-6">
        {messages.length === 0 && !sending ? (
          <div className="mx-auto flex h-full max-w-xl flex-col justify-center">
            <h2 className="text-center font-serif text-xl font-semibold">{t("chat.emptyTitle")}</h2>
            <p className="mx-auto mt-2 max-w-md text-center text-sm text-muted">{t("chat.empty")}</p>
            <div className="mt-6 grid gap-2 sm:grid-cols-2">
              {chips.map((c) => (
                <button
                  key={c}
                  onClick={() => (c.endsWith(": ") ? (setText(c), inputRef.current?.focus()) : send(c))}
                  className="rounded-xl bg-paper px-4 py-3 text-left text-sm text-ink ring-1 ring-line transition hover:ring-brand/50"
                >
                  {c.replace(/: $/, "…")}
                </button>
              ))}
            </div>
          </div>
        ) : (
          <div className="mx-auto max-w-2xl space-y-6">
            {messages.map((m) => {
              const meta = citationsOf(m);
              if (m.role === "user")
                return (
                  <div key={m.id} className="flex justify-end">
                    <p className="max-w-[85%] whitespace-pre-wrap rounded-2xl rounded-br-md bg-brand-soft px-4 py-2.5 text-sm text-ink">{m.content}</p>
                  </div>
                );
              return (
                <div key={m.id} className="flex gap-3">
                  <span aria-hidden className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand font-serif text-sm font-bold text-on-brand">H</span>
                  <div className="min-w-0 flex-1 space-y-3 text-sm text-ink">
                    <Markdown text={m.content} />
                    <CitationChips items={meta.citations ?? []} />
                    <div className="flex flex-wrap items-center gap-2">
                      <AiLabel />
                      {meta.confidence && <ConfidenceBadge level={meta.confidence} />}
                      {!!meta.missing_facts?.length && <span className="text-xs text-muted">{t("chat.wouldHelp")} {meta.missing_facts.join("; ")}</span>}
                    </div>
                  </div>
                </div>
              );
            })}
            {sending && (
              <div className="flex gap-3">
                <span aria-hidden className="mt-0.5 grid h-7 w-7 shrink-0 place-items-center rounded-full bg-brand font-serif text-sm font-bold text-on-brand">H</span>
                <StagedProgress steps={[t("chat.step1"), t("chat.step2"), t("chat.step3")]} every={3500} />
              </div>
            )}
          </div>
        )}
      </div>

      <div className="border-t border-line/70 bg-card px-3 pb-3 pt-3 sm:px-6">
        <div className="mx-auto max-w-2xl space-y-2">
          {error && <ErrorBox message={error} onRetry={() => send()} retryLabel={t("common.tryAgain")} />}
          {notice && <p role="status" className="text-xs text-muted">{notice}</p>}
          <form
            onSubmit={(e) => { e.preventDefault(); send(); }}
            className="flex items-end gap-2 rounded-2xl bg-paper p-2 ring-1 ring-line transition focus-within:ring-2 focus-within:ring-brand/40"
          >
            <label htmlFor="chat-input" className="sr-only">{t("chat.title")}</label>
            <textarea
              id="chat-input"
              ref={inputRef}
              rows={1}
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={onKeyDown}
              placeholder={t("chat.placeholder")}
              maxLength={3000}
              aria-describedby="chat-keys"
              className="max-h-[200px] min-h-10 flex-1 resize-none bg-transparent px-2 py-2 text-base text-ink placeholder:text-muted focus:outline-none sm:text-sm"
            />
            {sending ? (
              <button type="button" onClick={stop} aria-label={t("chat.stop")} title={t("chat.stop")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-ink text-paper hover:opacity-90">
                <Square className="h-3.5 w-3.5 fill-current" aria-hidden />
              </button>
            ) : (
              <button type="submit" disabled={!text.trim()} aria-label={t("chat.send")} title={t("chat.send")} className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-brand text-on-brand transition hover:bg-brand-dark disabled:bg-line disabled:text-muted">
                <ArrowUp className="h-4 w-4" aria-hidden />
              </button>
            )}
          </form>
          <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1">
            <Disclaimer compact />
            <span id="chat-keys" className="hidden text-xs text-muted sm:inline">{t("chat.keys")}</span>
          </div>
        </div>
      </div>
    </div>
  );
}

function AddMilestone({ caseId, onSaved, onSafety, onCancel, initialKind = "event", safetyAck = false }: { caseId: string; onSaved: (m: Milestone, analyseNow: boolean) => void; onSafety: () => void; onCancel: () => void; initialKind?: string; safetyAck?: boolean }) {
  const today = new Date().toISOString().slice(0, 10);
  const t = useT();
  const [f, setF] = useState({ occurred_on: today, kind: initialKind, raw_text: "", advocate_advice_text: "" });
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
        json: { ...f, source, transcript_confirmed: source === "text" ? true : transcriptConfirmed, advocate_advice_text: f.advocate_advice_text || null, safety_ack: safetyAck },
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
        <div className="flex items-center justify-end gap-2">
          <Button type="button" variant="ghost" onClick={onCancel}>{t("ws.cancel")}</Button>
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
      {error && <div className="mt-3"><ErrorBox message={error} onRetry={load} retryLabel={t("common.tryAgain")} /></div>}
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
