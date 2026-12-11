"use client";
// 9.6 Stage form (the third view). Fixed questions from config, "I do not know" on every
// question, autosave, progress, then up to three optional AI follow-up questions.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Card, ErrorBox, Input, Label, PageHeader, Select, Spinner, Textarea } from "@/components/ui";
import { AiLabel } from "@/components/ai";
import { STAGE_INFO, UNKNOWN, questionsFor, type Question, type StageCode } from "@/lib/config/stages";
import { api } from "@/lib/fetcher";

type Answers = Record<string, string | number | string[] | null>;

export default function StageForm({ caseId, caseTitle, stage, initial }: { caseId: string; caseTitle: string; stage: StageCode; initial: Record<string, unknown> }) {
  const router = useRouter();
  const questions = questionsFor(stage);
  const [answers, setAnswers] = useState<Answers>(() => {
    const a: Answers = {};
    for (const q of questions) if (initial[q.id] !== undefined) a[q.id] = initial[q.id] as Answers[string];
    return a;
  });
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [error, setError] = useState<string | null>(null);
  const [phase, setPhase] = useState<"form" | "followups">("form");
  const [followups, setFollowups] = useState<string[] | null>(null);
  const [followupAnswers, setFollowupAnswers] = useState<string[]>([]);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const first = useRef(true);

  async function save(extra?: { question: string; answer: string }[]) {
    setSaveState("saving");
    try {
      await api(`/api/cases/${caseId}/stage-form`, { method: "PUT", json: { stage, answers, followup_answers: extra } });
      setSaveState("saved");
      return true;
    } catch (e) {
      setSaveState("error");
      setError((e as Error).message);
      return false;
    }
  }

  // Autosave 800ms after the last change.
  useEffect(() => {
    if (first.current) {
      first.current = false;
      return;
    }
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => save(), 800);
    return () => {
      if (timer.current) clearTimeout(timer.current);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [answers]);

  const answered = questions.filter((q) => answers[q.id] !== undefined && answers[q.id] !== "" && answers[q.id] !== null).length;
  const missingRequired = questions.filter((q) => q.required && (answers[q.id] === undefined || answers[q.id] === ""));

  async function finishForm() {
    if (missingRequired.length) {
      setError(`Please answer: ${missingRequired.map((q) => q.label).join("; ")} (or tick “I do not know”).`);
      return;
    }
    setError(null);
    if (!(await save())) return;
    setPhase("followups");
    try {
      const res = await api<{ questions: string[] }>(`/api/cases/${caseId}/followups`, { method: "POST" });
      setFollowups(res.questions);
      setFollowupAnswers(res.questions.map(() => ""));
      if (res.questions.length === 0) router.push(`/cases/${caseId}`);
    } catch {
      setFollowups([]);
      router.push(`/cases/${caseId}`);
    }
  }

  async function finishFollowups(skip: boolean) {
    if (!skip && followups) {
      const extra = followups.map((q, i) => ({ question: q, answer: followupAnswers[i] ?? "" })).filter((x) => x.answer.trim());
      if (extra.length && !(await save(extra))) return;
    }
    router.push(`/cases/${caseId}`);
  }

  if (phase === "followups") {
    return (
      <div className="mx-auto max-w-2xl space-y-4">
        <PageHeader title="A few more questions" subtitle="Optional. Answer any that you can, or skip." />
        {!followups ? (
          <Card><Spinner label="Looking for anything important that is missing…" /></Card>
        ) : (
          <Card className="space-y-4">
            <AiLabel />
            {followups.map((q, i) => (
              <div key={i}>
                <Label>{q}</Label>
                <Textarea value={followupAnswers[i]} onChange={(e) => setFollowupAnswers(followupAnswers.map((a, j) => (j === i ? e.target.value : a)))} />
              </div>
            ))}
            <div className="flex justify-end gap-2">
              <Button variant="secondary" onClick={() => finishFollowups(true)}>Skip</Button>
              <Button onClick={() => finishFollowups(false)}>Save and go to my case</Button>
            </div>
          </Card>
        )}
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <PageHeader title={`${STAGE_INFO[stage].name}: a few questions`} subtitle={`Step 3 of 3 · ${caseTitle}. Answers save automatically.`} />
      <div className="sticky top-0 z-10 -mx-4 bg-paper/95 px-4 py-2 backdrop-blur">
        <div className="flex items-center justify-between text-xs text-muted">
          <span>{answered} of {questions.length} answered</span>
          <span>{saveState === "saving" ? "Saving…" : saveState === "saved" ? "Saved" : saveState === "error" ? "Not saved" : ""}</span>
        </div>
        <div className="mt-1 h-1.5 rounded-full bg-line">
          <div className="h-1.5 rounded-full bg-brand transition-all" style={{ width: `${(answered / questions.length) * 100}%` }} />
        </div>
      </div>

      <Card className="space-y-6">
        {questions.map((q) => (
          <QuestionField key={q.id} q={q} value={answers[q.id]} onChange={(v) => setAnswers((a) => ({ ...a, [q.id]: v }))} />
        ))}
      </Card>
      {error && <ErrorBox message={error} />}
      <div className="flex justify-end">
        <Button onClick={finishForm}>Continue</Button>
      </div>
    </div>
  );
}

function QuestionField({ q, value, onChange }: { q: Question; value: Answers[string] | undefined; onChange: (v: Answers[string]) => void }) {
  const unknown = value === UNKNOWN;
  const id = `q_${q.id}`;
  const v = unknown ? "" : value;
  return (
    <div>
      <Label htmlFor={id} hint={q.help}>
        {q.label} {q.required && <span className="text-danger">*</span>}
      </Label>
      <fieldset disabled={unknown} className={unknown ? "opacity-50" : ""}>
        {q.type === "textarea" && <Textarea id={id} value={(v as string) ?? ""} onChange={(e) => onChange(e.target.value)} />}
        {q.type === "text" && <Input id={id} value={(v as string) ?? ""} onChange={(e) => onChange(e.target.value)} />}
        {q.type === "date" && <Input id={id} type="date" value={(v as string) ?? ""} onChange={(e) => onChange(e.target.value)} className="max-w-xs" />}
        {q.type === "number" && <Input id={id} type="number" min={0} inputMode="numeric" value={(v as number | string) ?? ""} onChange={(e) => onChange(e.target.value === "" ? "" : Number(e.target.value))} className="max-w-xs" />}
        {q.type === "select" && (
          <Select id={id} value={(v as string) ?? ""} onChange={(e) => onChange(e.target.value)} className="max-w-sm">
            <option value="">Choose…</option>
            {q.options!.map((o) => <option key={o}>{o}</option>)}
          </Select>
        )}
        {(q.type === "yesno" || q.type === "yesnopartly") && (
          <div className="flex flex-wrap gap-2">
            {(q.type === "yesno" ? ["yes", "no"] : ["yes", "partly", "no"]).map((o) => (
              <button
                type="button"
                key={o}
                onClick={() => onChange(o)}
                aria-pressed={v === o}
                className={`rounded-lg border px-4 py-1.5 text-sm capitalize ${v === o ? "border-brand bg-brand-soft text-brand" : "border-line bg-white"}`}
              >
                {o}
              </button>
            ))}
          </div>
        )}
        {q.type === "multiselect" && (
          <div className="grid gap-1 sm:grid-cols-2">
            {q.options!.map((o) => {
              const arr = Array.isArray(v) ? v : [];
              return (
                <label key={o} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={arr.includes(o)} onChange={(e) => onChange(e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))} />
                  {o}
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
      <label className="mt-1 inline-flex items-center gap-1.5 text-xs text-muted">
        <input type="checkbox" checked={unknown} onChange={(e) => onChange(e.target.checked ? UNKNOWN : "")} />I do not know
      </label>
    </div>
  );
}
