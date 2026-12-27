"use client";
// The advice check result card (Spec 9.7, the key feature). Blocks in the required order.
// The wording here never implies an advocate is acting in bad faith.
import { useState } from "react";
import { ThumbsDown, ThumbsUp } from "lucide-react";
import { Badge, Card } from "./ui";
import { AiLabel, Citations, ConfidenceBadge, Disclaimer, MissingFacts, type CitationView } from "./ai";
import type { AdviceCheckOutput } from "@/lib/ai/schemas";
import { api } from "@/lib/fetcher";

export type AnalysisRow = {
  id: string;
  milestone_id: string | null;
  output_json: AdviceCheckOutput & { sources_found?: boolean };
  citations_json: CitationView[];
  confidence: "high" | "medium" | "low";
  missing_facts_json: string[];
  helpful: boolean | null;
  created_at: string;
};

const BENEFIT_LABEL: Record<string, string> = {
  you: "May benefit you",
  "the other side": "May benefit the other side",
  neither: "May benefit neither side",
  depends: "Depends on facts not yet known",
};

export function AdviceCard({ a }: { a: AnalysisRow }) {
  const o = a.output_json;
  const [helpful, setHelpful] = useState<boolean | null>(a.helpful);

  async function feedback(v: boolean) {
    setHelpful(v);
    try {
      await api(`/api/analyses/${a.id}`, { method: "PATCH", json: { helpful: v }, wait: false });
    } catch {
      /* non-critical */
    }
  }

  return (
    <Card className="space-y-5">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="mr-auto font-serif text-lg font-semibold">Advice check</h3>
        <AiLabel />
        {o.looks_standard && <Badge tone="brand">Looks like a common approach</Badge>}
        <ConfidenceBadge level={a.confidence} />
      </div>

      <Section n={1} title="What this means">
        <p>{o.meaning}</p>
      </Section>
      <Section n={2} title="Short-term effects on your case">
        <List items={o.short_term_effects} />
      </Section>
      <Section n={3} title="Long-term effects on your case">
        <List items={o.long_term_effects} />
      </Section>
      <Section n={4} title="Who this may benefit">
        <ul className="space-y-2">
          {o.who_may_benefit.map((w, i) => (
            <li key={i}>
              <span className="font-medium">{BENEFIT_LABEL[w.party] ?? w.party}.</span> {w.reasoning}
            </li>
          ))}
        </ul>
      </Section>
      <Section n={5} title="Other options that existed at this stage">
        <p className="mb-2 text-xs text-muted">Your advocate may know facts that are not recorded here. Treat these as options to discuss, not better choices.</p>
        <div className="grid gap-3 md:grid-cols-2">
          {o.other_options.map((opt, i) => (
            <div key={i} className="rounded-lg border border-line bg-paper p-3">
              <p className="font-medium">{opt.option}</p>
              <Mini title="Advantages" items={opt.advantages} />
              <Mini title="Risks" items={opt.risks} />
              <Mini title="What to find out" items={opt.find_out} />
            </div>
          ))}
        </div>
      </Section>
      <Section n={6} title="Questions to ask your advocate">
        <ol className="list-decimal space-y-1 pl-5">
          {o.questions_to_ask.map((q, i) => <li key={i}>{q}</li>)}
        </ol>
      </Section>
      <Section n={7} title="Sources cited">
        <Citations items={a.citations_json} />
      </Section>
      <Section n={8} title="How sure is this?">
        <div className="space-y-2">
          <ConfidenceBadge level={a.confidence} />
          <MissingFacts items={a.missing_facts_json} />
        </div>
      </Section>

      <div className="flex flex-wrap items-center justify-between gap-3 border-t border-line pt-4">
        <div className="flex items-center gap-2 text-sm text-muted">
          Was this helpful?
          <button type="button" aria-label="Helpful" aria-pressed={helpful === true} onClick={() => feedback(true)} className={helpful === true ? "text-brand" : "hover:text-brand"}>
            <ThumbsUp className="h-4 w-4" />
          </button>
          <button type="button" aria-label="Not helpful" aria-pressed={helpful === false} onClick={() => feedback(false)} className={helpful === false ? "text-danger" : "hover:text-danger"}>
            <ThumbsDown className="h-4 w-4" />
          </button>
        </div>
        <span className="text-xs text-muted">{new Date(a.created_at).toLocaleString("en-KE")}</span>
      </div>
      <Disclaimer />
    </Card>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="text-sm">
      <h4 className="mb-1 flex items-center gap-2 font-medium text-ink">
        <span className="grid h-5 w-5 place-items-center rounded-full bg-brand-soft text-xs text-brand">{n}</span>
        {title}
      </h4>
      <div className="pl-7 text-ink/90">{children}</div>
    </section>
  );
}
function List({ items }: { items: string[] }) {
  return <ul className="list-disc space-y-1 pl-5">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>;
}
function Mini({ title, items }: { title: string; items: string[] }) {
  if (!items?.length) return null;
  return (
    <div className="mt-2">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{title}</p>
      <ul className="list-disc pl-4 text-sm">{items.map((x, i) => <li key={i}>{x}</li>)}</ul>
    </div>
  );
}
