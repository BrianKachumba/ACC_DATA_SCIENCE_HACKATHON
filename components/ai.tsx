"use client";
// Components shown wherever AI output appears: the disclaimer, the AI label, confidence,
// missing facts, clickable citations, and the safety fallback.
import { useState } from "react";
import { Badge } from "./ui";
import ACC from "@/config/acc.json";
import { useLang, useT } from "./LangProvider";
import { api } from "@/lib/fetcher";

export type CitationView = { source_id: string; document_title: string; section_label: string; source_url?: string | null; excerpt: string };

export function Disclaimer({ compact }: { compact?: boolean }) {
  const t = useT();
  return (
    <p className={compact ? "text-xs text-muted" : "rounded-lg bg-warn-soft px-3 py-2 text-xs text-warn"}>
      <strong>{t("disclaimer.strong")}</strong> {t("disclaimer.rest")}
    </p>
  );
}

export function AiLabel() {
  const t = useT();
  return <Badge tone="accent">{t("ai.label")}</Badge>;
}

export function ConfidenceBadge({ level }: { level: "high" | "medium" | "low" }) {
  const t = useT();
  const tone = level === "high" ? "brand" : level === "medium" ? "warn" : "danger";
  return <Badge tone={tone}>{t("ai.confidence")}: {t(`ai.confidence.${level}`)}</Badge>;
}

export function MissingFacts({ items }: { items: string[] }) {
  const t = useT();
  if (!items?.length) return null;
  return (
    <div>
      <p className="text-sm font-medium text-ink">{t("ai.missingFacts")}</p>
      <ul className="mt-1 list-disc space-y-0.5 pl-5 text-sm text-muted">
        {items.map((m, i) => (
          <li key={i}>{m}</li>
        ))}
      </ul>
    </div>
  );
}

export function Citations({ items, emptyNote = true }: { items: CitationView[]; emptyNote?: boolean }) {
  const [open, setOpen] = useState<string | null>(null);
  const t = useT();
  if (!items?.length) {
    return emptyNote ? (
      <p className="text-sm text-muted">
        {t("ai.noSource")}
      </p>
    ) : null;
  }
  return (
    <div>
      <p className="text-sm font-medium text-ink">{t("ai.sources")}</p>
      <ul className="mt-1 space-y-1">
        {items.map((c) => (
          <li key={c.source_id} className="text-sm">
            <button
              type="button"
              onClick={() => setOpen(open === c.source_id ? null : c.source_id)}
              className="text-left text-brand underline-offset-2 hover:underline"
              aria-expanded={open === c.source_id}
            >
              [{c.source_id}] {c.document_title}, {c.section_label}
            </button>
            {open === c.source_id && (
              <blockquote className="mt-1 max-h-64 overflow-auto whitespace-pre-wrap rounded-md border-l-4 border-brand bg-brand-soft/50 px-3 py-2 text-xs text-ink">
                {c.excerpt}
                <ExplainSection title={c.document_title} section={c.section_label} />
                {c.source_url && (
                  <a href={c.source_url} target="_blank" rel="noreferrer" className="mt-2 block text-brand underline">
                    Open the original source
                  </a>
                )}
              </blockquote>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

/**
 * Under a law quote: a plain-language explanation in Kiswahili or English, written once by the AI
 * and reused. Labelled as AI, with the original text kept above it as the authority.
 */
function ExplainSection({ title, section }: { title: string; section: string }) {
  const t = useT();
  const [state, setState] = useState<{ lang: "en" | "sw"; text?: string; error?: string; busy?: boolean } | null>(null);
  async function explain(lang: "en" | "sw") {
    setState({ lang, busy: true });
    try {
      const r = await api<{ explanation: string }>("/api/kb/explain", { method: "POST", json: { document_title: title, section_label: section, lang }, wait: false });
      setState({ lang, text: r.explanation });
    } catch (e) {
      setState({ lang, error: (e as Error).message });
    }
  }
  // Kiswahili first: most people reading an English law quote here want it in plain Kiswahili.
  const order: ("en" | "sw")[] = ["sw", "en"];
  return (
    <span className="mt-2 block whitespace-normal border-t border-brand/20 pt-2">
      {!state?.text && (
        <span className="flex flex-wrap gap-2">
          {order.map((l) => (
            <button key={l} type="button" disabled={state?.busy} onClick={() => explain(l)} className="rounded-full bg-card px-2.5 py-1 text-xs text-brand ring-1 ring-brand/30 hover:ring-brand">
              {state?.busy && state.lang === l ? t("explain.busy") : l === "sw" ? t("explain.sw") : t("explain.en")}
            </button>
          ))}
        </span>
      )}
      {state?.text && (
        <span className="block">
          <span className="mb-1 flex items-center gap-2">
            <AiLabel />
            <span className="text-[11px] text-muted">{t("explain.note")}</span>
          </span>
          <span lang={state.lang} className="block text-sm">{state.text}</span>
        </span>
      )}
      {state?.error && <span className="mt-1 block text-xs text-danger">{state.error}</span>}
    </span>
  );
}

/** Shown instead of continuing when text suggests danger, violence or self-harm. */
export function SafetyNotice({ onContinue }: { onContinue?: () => void }) {
  const t = useT();
  const lang = useLang();
  return (
    <div role="alert" className="rounded-xl border border-danger/30 bg-danger-soft p-5 text-sm text-ink">
      <p className="font-serif text-lg font-semibold text-danger">{t("safety.title")}</p>
      <p className="mt-2">
        {t("safety.body")}
      </p>
      <ul className="mt-2 space-y-1">
        {ACC.emergencyContacts.map((c) => (
          <li key={c.label}>
            <strong>{lang === "sw" && c.label_sw ? c.label_sw : c.label}:</strong> {lang === "sw" && c.number_sw ? c.number_sw : c.number}
          </li>
        ))}
      </ul>
      <p className="mt-2">{t("safety.after")}</p>
      {onContinue && (
        <button type="button" onClick={onContinue} className="mt-3 text-sm text-brand underline">
          {t("safety.continue")}
        </button>
      )}
    </div>
  );
}

/** Compact citations under a chat answer: small chips; tapping one opens the exact text. */
export function CitationChips({ items }: { items: CitationView[] }) {
  const [open, setOpen] = useState<string | null>(null);
  const t = useT();
  if (!items?.length) return <p className="text-xs text-muted">{t("ai.noSource")}</p>;
  const active = items.find((c) => c.source_id === open);
  return (
    <div>
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-xs text-muted">{t("ai.sources")}</span>
        {items.map((c) => (
          <button
            key={c.source_id}
            type="button"
            onClick={() => setOpen(open === c.source_id ? null : c.source_id)}
            aria-expanded={open === c.source_id}
            title={`${c.document_title}, ${c.section_label}`}
            className={
              "max-w-[16rem] truncate rounded-full px-2.5 py-1 text-xs ring-1 transition " +
              (open === c.source_id ? "bg-brand-soft text-brand ring-brand/40" : "bg-card text-ink ring-line hover:ring-brand/50")
            }
          >
            {c.section_label} · {c.document_title}
          </button>
        ))}
      </div>
      {active && (
        <blockquote className="animate-fade-in mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg border-l-4 border-brand bg-brand-soft/50 px-3 py-2 text-xs text-ink">
          <span className="mb-1 block font-semibold">{active.document_title}, {active.section_label}</span>
          {active.excerpt}
          <ExplainSection title={active.document_title} section={active.section_label} />
          {active.source_url && (
            <a href={active.source_url} target="_blank" rel="noreferrer" className="mt-2 block text-brand underline">
              Open the original source
            </a>
          )}
        </blockquote>
      )}
    </div>
  );
}
