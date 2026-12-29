// Cost and latency per AI decision, from the evaluation runs (scripts/run-evals.ts records one
// entry per distinct AI call). Tokens are estimated as characters / 4, the usual rule of thumb
// for English; Kiswahili runs a little higher, so treat the figures as estimates.
//
// PRICES: paid-tier list prices in USD per 1 million tokens. On the free tier every call costs $0;
// these show what the same work would cost if the Commission moved to the paid tier. Check the
// provider's pricing page and update before quoting: https://ai.google.dev/gemini-api/docs/pricing
export const PRICES: Record<string, { input: number; output: number; checked: string }> = {
  "gemini-3.5-flash-lite": { input: 0.3, output: 2.5, checked: "2026-12-26" },
  "gemini-3.5-flash": { input: 1.5, output: 7.5, checked: "2026-12-26 (assumed same as later Flash list price; confirm)" },
};
/** Shillings per US dollar. Set to the day's rate before quoting. */
export const KSH_PER_USD = 129;

export type UsageEntry = { pipeline: string; model: string; in_chars: number; out_chars: number; ms: number };

export const PIPELINE_NAMES: Record<string, string> = {
  summary: "Case summary",
  followups: "Follow-up questions",
  advice: "Advice check",
  chat: "Chat answer",
  complaint: "Complaint draft",
  triage: "Triage (officer)",
  intake: "Intake extraction",
  explain: "Explain a decision",
  citation_check: "Citation check (second reader)",
  naive: "Plain-AI baseline (not in the app)",
  judge: "Judge (evaluation only)",
  other: "Other",
};

const tokens = (chars: number) => Math.ceil(chars / 4);

function pct(xs: number[], p: number) {
  if (!xs.length) return null;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.max(0, Math.ceil((p / 100) * s.length) - 1))];
}

export type CostRow = {
  pipeline: string;
  label: string;
  calls: number;
  in_tokens: number;
  out_tokens: number;
  p50_ms: number | null;
  p90_ms: number | null;
  usd_per_call: number | null;
  ksh_per_1000: number | null;
};

export function costTable(entries: UsageEntry[], prices = PRICES, ksh = KSH_PER_USD): CostRow[] {
  const by = new Map<string, UsageEntry[]>();
  for (const e of entries) by.set(e.pipeline, [...(by.get(e.pipeline) ?? []), e]);
  return [...by.entries()]
    .map(([pipeline, es]) => {
      const inT = es.reduce((a, e) => a + tokens(e.in_chars), 0) / es.length;
      const outT = es.reduce((a, e) => a + tokens(e.out_chars), 0) / es.length;
      const priced = es.filter((e) => prices[e.model]);
      const usd = priced.length
        ? priced.reduce((a, e) => a + (tokens(e.in_chars) * prices[e.model].input + tokens(e.out_chars) * prices[e.model].output) / 1e6, 0) / priced.length
        : null;
      const ms = es.map((e) => e.ms).filter((x) => x > 0);
      return {
        pipeline,
        label: PIPELINE_NAMES[pipeline] ?? pipeline,
        calls: es.length,
        in_tokens: Math.round(inT),
        out_tokens: Math.round(outT),
        p50_ms: pct(ms, 50),
        p90_ms: pct(ms, 90),
        usd_per_call: usd,
        ksh_per_1000: usd == null ? null : Math.round(usd * 1000 * ksh),
      };
    })
    .sort((a, b) => b.calls - a.calls);
}

/** Which pipeline a system prompt belongs to, from its "PIPELINE X" header. */
export function pipelineOf(system: string): string {
  const m = /PIPELINE ([A-HM]):/.exec(system);
  if (m) return { A: "summary", B: "followups", C: "advice", D: "chat", E: "complaint", F: "triage", G: "intake", H: "explain", M: "citation_check" }[m[1]]!;
  if (/officer of Kenya's Advocates Complaints Commission/.test(system)) return "intake";
  if (/legal information assistant for people in Kenya/.test(system)) return "explain";
  if (/^You are a helpful assistant/.test(system)) return "naive";
  return "other";
}
