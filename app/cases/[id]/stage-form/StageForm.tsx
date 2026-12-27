"use client";
// 9.6 Stage form (the third view). Fixed questions from config, "I do not know" on every
// question, autosave, progress, then up to three optional AI follow-up questions.
import { useEffect, useRef, useState } from "react";
import { useRouter } from "@/lib/use-router";
import clsx from "clsx";
import { Breadcrumbs, Button, Card, ErrorBox, ErrorSummary, FieldError, Input, Label, PageHeader, Select, Textarea } from "@/components/ui";
import { AiLabel } from "@/components/ai";
import { StagedProgress } from "@/components/Progress";
import { useToast } from "@/components/Toast";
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
  const toast = useToast();
  // Short pages of a few questions each (one-thing-per-page, GOV.UK), instead of one long form.
  const PER_STEP = 4;
  const steps = Math.max(1, Math.ceil(questions.length / PER_STEP));
  const [step, setStep] = useState(0);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const topRef = useRef<HTMLDivElement>(null);
  const pageQuestions = questions.slice(step * PER_STEP, step * PER_STEP + PER_STEP);

  async function save(extra?: { question: string; answer: string }[]) {
    setSaveState("saving");
    try {
      await api(`/api/cases/${caseId}/stage-form`, { method: "PUT", json: { stage, answers, followup_answers: extra }, wait: false });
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
  const isMissing = (q: Question) => q.required && (answers[q.id] === undefined || answers[q.id] === "" || (Array.isArray(answers[q.id]) && !(answers[q.id] as string[]).length));

  function checkPage(qs: Question[]) {
    const errs: Record<string, string> = {};
    for (const q of qs) if (isMissing(q)) errs[q.id] = `Answer “${q.label}”, or choose “I do not know”`;
    setFieldErrors(errs);
    const firstBad = qs.find((q) => errs[q.id]);
    if (firstBad) document.getElementById(`q_${firstBad.id}`)?.focus();
    return !firstBad;
  }

  function goStep(n: number) {
    setStep(n);
    setFieldErrors({});
    topRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  async function next() {
    if (!checkPage(pageQuestions)) return;
    if (step < steps - 1) return goStep(step + 1);
    await finishForm();
  }

  async function finishForm() {
    if (!checkPage(questions)) {
      const firstBad = questions.findIndex((q) => isMissing(q));
      if (firstBad >= 0) setStep(Math.floor(firstBad / PER_STEP));
      return;
    }
    setError(null);
    if (!(await save())) return;
    toast("Your answers are saved");
    setPhase("followups");
    try {
      const res = await api<{ questions: string[] }>(`/api/cases/${caseId}/followups`, { method: "POST", wait: false });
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
          <Card>
            <StagedProgress steps={["Reading your answers…", "Looking for anything important that is missing…", "Writing a few short questions…"]} every={3500} />
          </Card>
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

  const errorList = pageQuestions.filter((q) => fieldErrors[q.id]).map((q) => ({ field: `q_${q.id}`, message: fieldErrors[q.id] }));

  return (
    <div ref={topRef} className="mx-auto max-w-2xl scroll-mt-24 space-y-5">
      <Breadcrumbs items={[{ label: "My cases", href: "/cases" }, { label: caseTitle, href: `/cases/${caseId}` }, { label: "Stage questions" }]} />
      <PageHeader title={`${STAGE_INFO[stage].name}: a few questions`} subtitle="Answers save automatically. If you are not sure, choose “I do not know”." />
      <div>
        <div className="flex items-center justify-between text-xs text-muted">
          <span className="font-medium text-ink tabular">
            Step {step + 1} of {steps}
          </span>
          <span aria-live="polite" className="tabular">
            {answered} of {questions.length} answered{saveState === "saving" ? " · Saving…" : saveState === "saved" ? " · Saved" : saveState === "error" ? " · Not saved" : ""}
          </span>
        </div>
        <div className="mt-2 flex gap-1" aria-hidden>
          {Array.from({ length: steps }).map((_, i) => (
            <span key={i} className={clsx("h-1.5 flex-1 rounded-full transition", i <= step ? "bg-brand" : "bg-line")} />
          ))}
        </div>
      </div>

      <ErrorSummary errors={errorList} />
      <Card className="space-y-8">
        {pageQuestions.map((q) => (
          <QuestionField key={q.id} q={q} value={answers[q.id]} error={fieldErrors[q.id]} onChange={(v) => { setAnswers((a) => ({ ...a, [q.id]: v })); setFieldErrors((f) => ({ ...f, [q.id]: "" })); }} />
        ))}
      </Card>
      {error && <ErrorBox message={error} />}
      <div className="flex items-center justify-between gap-3">
        {step > 0 ? (
          <Button variant="ghost" onClick={() => goStep(step - 1)}>← Back</Button>
        ) : (
          <span />
        )}
        <Button onClick={next}>{step < steps - 1 ? "Continue" : "Finish"}</Button>
      </div>
    </div>
  );
}

function QuestionField({ q, value, error, onChange }: { q: Question; value: Answers[string] | undefined; error?: string; onChange: (v: Answers[string]) => void }) {
  const unknown = value === UNKNOWN;
  const id = `q_${q.id}`;
  const v = unknown ? "" : value;
  return (
    <div className={error ? "-ml-4 border-l-4 border-danger pl-3 sm:-ml-5 sm:pl-4" : undefined}>
      <Label htmlFor={id} hint={q.help}>
        {q.label} {!q.required && <span className="font-normal text-muted">(optional)</span>}
      </Label>
      <FieldError id={`${id}_err`} message={error} />
      {unknown ? (
        <p className="flex items-center gap-3 rounded-lg bg-paper px-3 py-2.5 text-sm text-muted ring-1 ring-line">
          You chose “I do not know”.
          <button type="button" className="font-medium text-brand underline underline-offset-2" onClick={() => onChange("")}>
            Answer instead
          </button>
        </p>
      ) : (
      <fieldset aria-invalid={!!error} aria-describedby={error ? `${id}_err` : undefined}>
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
                id={o === "yes" ? id : undefined}
                className={`min-h-11 min-w-20 rounded-lg border px-4 py-2 text-sm font-medium capitalize sm:min-h-10 ${v === o ? "border-brand bg-brand-soft text-brand ring-1 ring-brand" : "border-line bg-card text-ink hover:border-brand/50"}`}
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
                <label key={o} className="flex min-h-10 items-center gap-2 rounded-lg px-2 text-sm hover:bg-paper">
                  <input type="checkbox" id={o === q.options![0] ? id : undefined} className="h-4 w-4 accent-brand" checked={arr.includes(o)} onChange={(e) => onChange(e.target.checked ? [...arr, o] : arr.filter((x) => x !== o))} />
                  {o}
                </label>
              );
            })}
          </div>
        )}
      </fieldset>
      )}
      {!unknown && (
        <button type="button" className="mt-2 text-sm text-muted underline underline-offset-2 hover:text-ink" onClick={() => onChange(UNKNOWN)}>
          I do not know
        </button>
      )}
    </div>
  );
}
