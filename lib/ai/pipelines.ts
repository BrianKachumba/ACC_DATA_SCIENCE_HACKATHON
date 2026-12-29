// Pipelines A to F (Spec Section 10.3). Each one builds the prompt from the shared
// preamble + its task, wraps user content in USER_DATA, retrieves sources where law is
// involved, calls the model through callJSON (validated), and finalises citations.
import "server-only";
import { callJSON } from "./client";
import {
  PIPELINE_A_SUMMARY,
  PIPELINE_B_FOLLOWUPS,
  PIPELINE_C_ADVICE,
  PIPELINE_D_CHAT,
  PIPELINE_E_COMPLAINT,
  PIPELINE_F_TRIAGE,
  PIPELINE_G_INTAKE,
  PIPELINE_H_EXPLAIN,
  PIPELINE_M_CITATIONS,
  SHARED_PREAMBLE,
  explainLanguageLine,
  formatSources,
  languageLine,
} from "./prompts";
import {
  AdviceCheckOutput,
  ChatOutput,
  ComplaintDraftOutput,
  ExplainOutput,
  FollowupsOutput,
  IntakeExtractionOutput,
  SummaryOutput,
  TriageOutput,
  type ConfirmedSummary,
} from "./schemas";
import { CitationCheckOutput, applyCitationCheck, citationCheckUser, citedSentences, splitMarkers, type CitationCheck } from "./citation-check";
import { finaliseCitations, retrieve, type RetrievedSource } from "./rag";
import { userData } from "./safety";
import { STAGE_INFO, type StageCode } from "@/lib/config/stages";
import { majorityVote, triageVotes, voteTemperature } from "@/lib/triage-vote";

type Lang = "en" | "sw";

export type CaseContext = {
  caseId: string;
  caseType: string;
  stage: StageCode;
  language: Lang;
  advocateName: string | null;
  advocateLsk: string | null;
  summary: ConfirmedSummary;
  answersByStage: Record<string, Record<string, unknown>>;
  milestones: {
    id: string;
    occurred_on: string;
    kind: string;
    raw_text: string;
    advocate_advice_text: string | null;
  }[];
};

function system(task: string, lang: Lang, sources?: string) {
  return [SHARED_PREAMBLE, task, languageLine(lang), sources].filter(Boolean).join("\n\n");
}

function caseBlock(ctx: CaseContext, milestoneLimit = 10) {
  return [
    `Case type: ${ctx.caseType}. Current stage: ${STAGE_INFO[ctx.stage].name}.`,
    userData("confirmed_summary", ctx.summary),
    userData("stage_form_answers", ctx.answersByStage),
    userData(
      "timeline_newest_first",
      ctx.milestones.slice(0, milestoneLimit).map((m) => ({
        id: m.id,
        date: m.occurred_on,
        kind: m.kind,
        text: m.raw_text,
        advocate_advice: m.advocate_advice_text,
      })),
    ),
  ].join("\n\n");
}

// ---------- A. Intake summary ----------
export async function runSummary(p: {
  userId: string;
  rawDescription: string;
  stage: StageCode;
  language: Lang;
  metadata: Record<string, unknown>;
  regenerateNote?: string;
}) {
  const user = [
    `Selected stage: ${p.stage} (${STAGE_INFO[p.stage].name}: ${STAGE_INFO[p.stage].description})`,
    userData("case_metadata", p.metadata),
    userData("case_description", p.rawDescription),
    p.regenerateNote ? userData("user_correction_note", p.regenerateNote) : "",
  ].join("\n\n");
  return callJSON({
    feature: "summary",
    userId: p.userId,
    schema: SummaryOutput,
    system: system(PIPELINE_A_SUMMARY, p.language),
    user,
  });
}

// ---------- B. Follow-up questions ----------
export async function runFollowups(userId: string, ctx: CaseContext) {
  return callJSON({
    feature: "followups",
    userId,
    model: "fast",
    schema: FollowupsOutput,
    system: system(PIPELINE_B_FOLLOWUPS, ctx.language),
    user: caseBlock(ctx, 5),
  });
}

// ---------- The second reader: does each cited source really say it? ----------
/** Adds a second or two. Without it (busy, out of quota, out of time) the answer is shown as it was written. */
async function checkedCitations<T extends { citations: { source_id: string }[] }>(data: T, sources: RetrievedSource[], started: number) {
  const tidy = splitMarkers(data);
  const items = citedSentences(tidy, new Set(sources.map((s) => s.id)));
  let checks: CitationCheck[] = [];
  const left = Math.min(12_000, 56_000 - (Date.now() - started));
  if (items.length && left > 3_000) {
    try {
      const r = await callJSON({
        feature: "citation_check",
        userId: null, // not a request of the user's own, so it does not use up their hourly limit
        model: "fast",
        schema: CitationCheckOutput,
        system: PIPELINE_M_CITATIONS,
        user: citationCheckUser(items, sources),
        temperature: 0,
        safetyScan: false,
        budgetMs: left,
      });
      checks = r.data.checks;
    } catch (e) {
      console.warn("citation check skipped", (e as Error).message);
    }
  }
  return finaliseCitations(applyCitationCheck(tidy, items, checks), sources);
}

// ---------- C. Advice check ----------
export async function runAdviceCheck(userId: string, ctx: CaseContext, adviceText: string, milestoneText: string) {
  const started = Date.now();
  const sources = await retrieve({ question: adviceText + " " + milestoneText, caseType: ctx.caseType, stage: ctx.stage });
  const res = await callJSON({
    feature: "advice_check",
    userId,
    schema: AdviceCheckOutput,
    system: system(PIPELINE_C_ADVICE, ctx.language, formatSources(sources)),
    user: [caseBlock(ctx), userData("milestone_being_checked", milestoneText), userData("advocate_advice_or_decision", adviceText)].join(
      "\n\n",
    ),
  });
  const { output, citations } = await checkedCitations(res.data, sources, started);
  return { ...res, data: output, citations, sourcesFound: sources.length > 0 };
}

// ---------- D. Chat ----------
export async function runChat(
  userId: string,
  ctx: CaseContext,
  history: { role: "user" | "assistant"; content: string }[],
  message: string,
) {
  const started = Date.now();
  // Follow-ups such as "and what about the receipt?" retrieve poorly on their own, so the
  // previous user message is added to the search (not to the question the model answers).
  const lastUser = [...history].reverse().find((h) => h.role === "user")?.content ?? "";
  const sources = await retrieve({ question: message, caseType: ctx.caseType, stage: ctx.stage, extraTerms: lastUser.slice(0, 300) });
  const res = await callJSON({
    feature: "chat",
    userId,
    schema: ChatOutput,
    system: system(PIPELINE_D_CHAT, ctx.language, formatSources(sources)),
    user: [caseBlock(ctx), userData("recent_messages", history.slice(-8)), userData("latest_user_message", message)].join("\n\n"),
  });
  const { output, citations } = await checkedCitations(res.data, sources, started);
  return { ...res, data: output, citations };
}

// ---------- E. Complaint draft ----------
export async function runComplaintDraft(userId: string, ctx: CaseContext, sharedMilestoneIds: string[]) {
  const shared = ctx.milestones.filter((m) => sharedMilestoneIds.includes(m.id));
  const user = [
    `Case type: ${ctx.caseType}.`,
    userData("advocate", { name: ctx.advocateName, lsk_number: ctx.advocateLsk }),
    userData("confirmed_summary", ctx.summary),
    userData("dispute_answers_S6", ctx.answersByStage.S6 ?? {}),
    userData(
      "shared_milestones",
      shared.map((m) => ({ id: m.id, date: m.occurred_on, kind: m.kind, text: m.raw_text, advocate_advice: m.advocate_advice_text })),
    ),
  ].join("\n\n");
  const res = await callJSON({
    feature: "complaint_draft",
    userId,
    schema: ComplaintDraftOutput,
    system: system(PIPELINE_E_COMPLAINT, ctx.language),
    user,
  });
  // Milestone ids must point at shared milestones only.
  const allowed = new Set(sharedMilestoneIds);
  res.data.chronology = res.data.chronology.map((c) => ({
    ...c,
    milestone_id: c.milestone_id && allowed.has(c.milestone_id) ? c.milestone_id : null,
  }));
  return res;
}

// ---------- F. ACC triage ----------
// Consensus voting: the same request runs TRIAGE_VOTES times (default 3) in parallel at a sampling
// temperature above 0, and the majority category wins. The share of runs that agree is the
// category's confidence, which /evals checks against how often each level was right. Urgency,
// provisions and the rationale come from the first run that chose the winning category.
// Retrieval runs once, so every vote sees the same sources. TRIAGE_VOTES=1 restores one call.
export async function runTriage(pack: unknown, categoryHint: string | null) {
  const sources = await retrieve({
    question: `advocate complaint ${categoryHint ?? ""} ${JSON.stringify(pack).slice(0, 1200)}`,
    extraTerms: "Advocates Act Advocates Complaints Commission complaint misconduct",
  });
  const n = triageVotes();
  const request = (i: number) =>
    callJSON({
      feature: "triage",
      userId: null,
      schema: TriageOutput,
      system: system(PIPELINE_F_TRIAGE, "en", formatSources(sources)),
      user: userData("complaint_pack", pack),
      ...(n > 1 ? { temperature: voteTemperature(), cacheTag: `vote${i + 1}` } : {}),
    });
  const settled = await Promise.allSettled(Array.from({ length: n }, (_, i) => request(i)));
  const runs = settled.flatMap((s) => (s.status === "fulfilled" ? [s.value] : []));
  if (!runs.length) throw (settled[0] as PromiseRejectedResult).reason;
  const vote = majorityVote(runs.map((r) => r.data.category), n)!;
  const res = runs.find((r) => r.data.category === vote.category)!;

  // Provisions must point at a retrieved source; drop any that do not (cite or say not found).
  const retrievedIds = new Set(sources.map((s) => s.id));
  res.data.relevant_provisions = res.data.relevant_provisions.filter((p) => retrievedIds.has(p.source_id));
  res.data.citations = [...res.data.citations, ...res.data.relevant_provisions.map((p) => ({ source_id: p.source_id }))];
  const { output, citations } = finaliseCitations(res.data, sources);
  const models = [...new Set(runs.map((r) => r.model))];
  return { ...res, model: models.join(", "), data: output, citations, vote };
}

// ---------- G. Officer intake extraction (ACC staff) ----------
// One call on the fast model: extraction is a reading task, and the free tier is slow.
// Contact details are redacted before the call (callJSON); the officer types them in.
export async function runIntakeExtraction(p: { userId: string; text: string; channel: string; receivedOn: string }) {
  const how = { email: "an email", letter: "a letter", walk_in: "an officer's notes of a walk-in visit", phone: "an officer's notes of a phone call" }[p.channel] ?? "a message";
  return callJSON({
    feature: "intake_extract",
    userId: p.userId,
    model: (process.env.INTAKE_MODEL as "main" | "fast" | undefined) === "main" ? "main" : "fast",
    schema: IntakeExtractionOutput,
    system: [PIPELINE_G_INTAKE, languageLine("en")].join("\n\n"),
    user: [`The ACC received this as ${how} on ${p.receivedOn}.`, userData("received_complaint", p.text)].join("\n\n"),
    // The quotes are the complainant's own words, which may well accuse the advocate; rewriting
    // them would break the evidence check. The officer reviews every field before it is saved.
    safetyScan: false,
  });
}

// ---------- H. Plain-language explanation of one law section ----------
export async function runExplainSection(p: { userId: string; lang: "en" | "sw"; title: string; section: string; text: string }) {
  return callJSON({
    feature: "explain_section",
    userId: p.userId,
    model: "fast",
    schema: ExplainOutput,
    system: [PIPELINE_H_EXPLAIN, explainLanguageLine(p.lang)].join("\n\n"),
    user: userData("law_section", { document: p.title, section: p.section, text: p.text.slice(0, 6000) }),
  });
}
