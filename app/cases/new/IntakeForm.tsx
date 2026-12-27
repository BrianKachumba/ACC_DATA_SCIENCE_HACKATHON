"use client";
// 9.4 Case intake (the first view).
import { useState } from "react";
import { useRouter } from "@/lib/use-router";
import clsx from "clsx";
import { Button, Card, ErrorBox, ErrorSummary, FieldError, Input, Label, PageHeader, Select, Textarea } from "@/components/ui";
import { SafetyNotice } from "@/components/ai";
import LskCheck from "@/components/LskCheck";
import { CASE_TYPES, KENYA_COUNTIES, STAGES, type StageCode } from "@/lib/config/stages";
import { useT } from "@/components/LangProvider";
import { api } from "@/lib/fetcher";

const FIELD_IDS: Record<string, string> = { title: "title", case_type: "type", raw_description: "desc", stage: "stage-S1" };

export default function IntakeForm({ defaultLanguage }: { defaultLanguage: "en" | "sw" }) {
  const router = useRouter();
  const t = useT();
  const [f, setF] = useState({
    title: "",
    case_type: "",
    county: "",
    court_or_forum: "",
    advocate_name: "",
    advocate_lsk_number: "",
    raw_description: "",
    stage: "" as StageCode | "",
    language: defaultLanguage,
  });
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [safety, setSafety] = useState(false);
  const [safetyAck, setSafetyAck] = useState(false);
  const [assisted, setAssisted] = useState(false);
  const [desk, setDesk] = useState({ centre: "", desk_officer: "", read_aloud_consent: false });
  const [part, setPart] = useState(0);
  const [errs, setErrs] = useState<Record<string, string>>({});
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => {
    setF({ ...f, [k]: e.target.value });
    if (errs[k]) setErrs({ ...errs, [k]: "" });
  };
  const PARTS = [t("intake.step1"), t("intake.step2"), t("intake.step3")];

  // Check only the questions on the current part; focus the first problem.
  function validate(p: number) {
    const e: Record<string, string> = {};
    if (p === 0) {
      if (!f.title.trim()) e.title = t("intake.errTitle");
      if (!f.case_type) e.case_type = t("intake.errType");
    }
    if (p === 1 && f.raw_description.trim().length < 20) e.raw_description = t("intake.errDesc");
    if (p === 2 && !f.stage) e.stage = t("intake.errStage");
    setErrs(e);
    const first = Object.keys(e)[0];
    if (first) document.getElementById(FIELD_IDS[first])?.focus();
    return !first;
  }

  function nextPart() {
    if (!validate(part)) return;
    setPart(part + 1);
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (part < 2) return nextPart();
    if (!validate(2)) return;
    if (!f.case_type || !f.stage) return setError(t("intake.needTypeStage"));
    if (assisted && (!desk.centre.trim() || !desk.desk_officer.trim() || !desk.read_aloud_consent)) {
      setPart(0);
      return setError("Assisted mode: enter the Huduma Centre and your name, and confirm you read the statements aloud.");
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ caseId?: string; safety?: boolean }>("/api/cases", { method: "POST", json: { ...f, assisted: assisted ? desk : null, safety_ack: safetyAck } });
      if (res.safety) return setSafety(true);
      router.push(`/cases/${res.caseId}/summary`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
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

  const short = f.raw_description.trim().length > 0 && f.raw_description.trim().length < 300;

  const errorList = Object.entries(errs).filter(([, m]) => m).map(([k, m]) => ({ field: FIELD_IDS[k], message: m }));

  return (
    <form onSubmit={submit} noValidate className="mx-auto max-w-2xl space-y-6">
      <PageHeader title={t("intake.title")} subtitle={t("intake.subtitle")} />

      <ol className="flex gap-2 text-xs" aria-label={t("intake.partOf", { n: String(part + 1), total: "3" })}>
        {PARTS.map((label, i) => (
          <li key={label} aria-current={part === i ? "step" : undefined} className="flex-1">
            <span className={clsx("block h-1.5 rounded-full", part >= i ? "bg-brand" : "bg-line")} />
            <span className={clsx("mt-1.5 block", part === i ? "font-semibold text-ink" : "text-muted")}>
              <span className="tabular">{i + 1}.</span> {label}
            </span>
          </li>
        ))}
      </ol>

      <ErrorSummary errors={errorList} />

      {part === 0 && (
        <>
          <Card className="space-y-5">
            <div>
              <Label htmlFor="title" hint={t("intake.caseTitleHint")}>{t("intake.caseTitle")}</Label>
              <FieldError id="title_err" message={errs.title} />
              <Input id="title" required maxLength={120} value={f.title} onChange={set("title")} aria-invalid={!!errs.title} aria-describedby={errs.title ? "title_err" : undefined} />
            </div>
            <div className="grid gap-5 sm:grid-cols-2">
              <div>
                <Label htmlFor="type">{t("intake.caseType")}</Label>
                <FieldError id="type_err" message={errs.case_type} />
                <Select id="type" required value={f.case_type} onChange={set("case_type")} aria-invalid={!!errs.case_type} aria-describedby={errs.case_type ? "type_err" : undefined}>
                  <option value="">{t("intake.choose")}</option>
                  {CASE_TYPES.map((ct) => <option key={ct} value={ct}>{t(`caseType.${ct}`)}</option>)}
                </Select>
              </div>
              <div>
                <Label htmlFor="county" hint={t("intake.optional")}>{t("intake.county")}</Label>
                <Select id="county" value={f.county} onChange={set("county")}>
                  <option value="">{t("intake.choose")}</option>
                  {KENYA_COUNTIES.map((c) => <option key={c}>{c}</option>)}
                </Select>
              </div>
              <div className="sm:col-span-2">
                <Label htmlFor="court" hint={t("intake.courtHint")}>{t("intake.court")}</Label>
                <Input id="court" value={f.court_or_forum} onChange={set("court_or_forum")} />
              </div>
              <div>
                <Label htmlFor="adv" hint={t("intake.optional")}>{t("intake.advName")}</Label>
                <Input id="adv" value={f.advocate_name} onChange={set("advocate_name")} />
              </div>
              <div>
                <Label htmlFor="lsk" hint={t("intake.advLskHint")}>{t("intake.advLsk")}</Label>
                <Input id="lsk" value={f.advocate_lsk_number} onChange={set("advocate_lsk_number")} />
              </div>
            </div>
            {f.advocate_name.trim().length > 2 && <LskCheck name={f.advocate_name.trim()} />}
          </Card>

          <details open={assisted} className="rounded-xl text-sm">
            <summary className="cursor-pointer text-muted underline underline-offset-2 hover:text-ink">{t("intake.assistedLink")}</summary>
            <Card className="mt-3 space-y-3 bg-accent-soft/40 ring-accent/30">
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={assisted} onChange={(e) => setAssisted(e.target.checked)} />
                <span>
                  <strong>Assisted mode:</strong> I am an ACC desk officer at a Huduma Centre, filling this in with the person present.
                </span>
              </label>
              {assisted && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <Label htmlFor="centre">Huduma Centre</Label>
                    <Input id="centre" value={desk.centre} onChange={(e) => setDesk({ ...desk, centre: e.target.value })} placeholder="e.g. Huduma Centre GPO, Nairobi" />
                  </div>
                  <div>
                    <Label htmlFor="desk_officer">Your name (desk officer)</Label>
                    <Input id="desk_officer" value={desk.desk_officer} onChange={(e) => setDesk({ ...desk, desk_officer: e.target.value })} />
                  </div>
                  <label className="flex items-start gap-2 text-sm sm:col-span-2">
                    <input type="checkbox" className="mt-0.5 h-4 w-4 accent-brand" checked={desk.read_aloud_consent} onChange={(e) => setDesk({ ...desk, read_aloud_consent: e.target.checked })} />
                    <span>
                      I have read the privacy notice and the statement &ldquo;HakiLens gives legal information, not legal advice&rdquo; aloud to the person,
                      in a language they understand, and they agreed to continue. The account and case belong to them.
                    </span>
                  </label>
                </div>
              )}
            </Card>
          </details>
        </>
      )}

      {part === 1 && (
        <Card className="space-y-3">
          <Label htmlFor="desc">{t("intake.describe")}</Label>
          <ul className="grid gap-x-4 gap-y-0.5 text-sm text-muted sm:grid-cols-2">
            <li>• {t("intake.p1")}</li>
            <li>• {t("intake.p2")}</li>
            <li>• {t("intake.p3")}</li>
            <li>• {t("intake.p4")}</li>
            <li>• {t("intake.p5")}</li>
          </ul>
          <FieldError id="desc_err" message={errs.raw_description} />
          <Textarea id="desc" required rows={12} value={f.raw_description} onChange={set("raw_description")} className="min-h-64" aria-invalid={!!errs.raw_description} aria-describedby={errs.raw_description ? "desc_err" : undefined} />
          <div className="flex justify-between gap-3 text-xs">
            <span className={clsx(short ? "text-warn" : "text-muted")}>{short ? t("intake.short") : " "}</span>
            <span className="shrink-0 text-muted tabular">{f.raw_description.length} {t("intake.chars")}</span>
          </div>
        </Card>
      )}

      {part === 2 && (
        <Card>
          <fieldset>
            <legend className="text-sm font-medium">{t("intake.where")}</legend>
            <p className="text-sm text-muted">{t("intake.whereHint")}</p>
            <FieldError id="stage_err" message={errs.stage} />
            <div className="mt-3 grid gap-3 sm:grid-cols-2">
              {STAGES.map((s) => (
                <button
                  type="button"
                  id={`stage-${s}`}
                  key={s}
                  onClick={() => { setF({ ...f, stage: s }); setErrs({ ...errs, stage: "" }); }}
                  aria-pressed={f.stage === s}
                  className={clsx(
                    "rounded-xl border p-4 text-left transition",
                    f.stage === s ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-line bg-card hover:border-brand/50",
                  )}
                >
                  <p className="text-sm font-medium">{t(`stage.${s}.name`)}</p>
                  <p className="mt-0.5 text-xs text-muted">{t(`stage.${s}.desc`)}</p>
                </button>
              ))}
            </div>
          </fieldset>
          <div className="mt-5 max-w-xs">
            <Label htmlFor="lang">{t("intake.lang")}</Label>
            <Select id="lang" value={f.language} onChange={set("language")}>
              <option value="en">English</option>
              <option value="sw">Kiswahili</option>
            </Select>
          </div>
        </Card>
      )}

      {error && <ErrorBox message={error} />}
      <div className="flex items-center justify-between gap-3">
        {part > 0 ? (
          <Button type="button" variant="ghost" onClick={() => { setPart(part - 1); setErrs({}); }}>← {t("intake.back")}</Button>
        ) : (
          <span />
        )}
        <Button type="submit" disabled={loading} busy={loading}>
          {part < 2 ? t("intake.next") : loading ? t("intake.saving") : t("intake.continue")}
        </Button>
      </div>
    </form>
  );
}
