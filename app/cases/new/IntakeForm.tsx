"use client";
// 9.4 Case intake (the first view).
import { useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { Button, Card, ErrorBox, Input, Label, PageHeader, Select, Textarea } from "@/components/ui";
import { SafetyNotice } from "@/components/ai";
import LskCheck from "@/components/LskCheck";
import { CASE_TYPES, KENYA_COUNTIES, STAGES, type StageCode } from "@/lib/config/stages";
import { useT } from "@/components/LangProvider";
import { api } from "@/lib/fetcher";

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
  const [assisted, setAssisted] = useState(false);
  const [desk, setDesk] = useState({ centre: "", desk_officer: "", read_aloud_consent: false });
  const set = (k: keyof typeof f) => (e: { target: { value: string } }) => setF({ ...f, [k]: e.target.value });

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    if (!f.case_type || !f.stage) return setError(t("intake.needTypeStage"));
    if (assisted && (!desk.centre.trim() || !desk.desk_officer.trim() || !desk.read_aloud_consent)) {
      return setError("Assisted mode: enter the Huduma Centre and your name, and confirm you read the statements aloud.");
    }
    setLoading(true);
    setError(null);
    try {
      const res = await api<{ caseId?: string; safety?: boolean }>("/api/cases", { method: "POST", json: { ...f, assisted: assisted ? desk : null } });
      if (res.safety) return setSafety(true);
      router.push(`/cases/${res.caseId}/summary`);
    } catch (err) {
      setError((err as Error).message);
    } finally {
      setLoading(false);
    }
  }

  if (safety) return <SafetyNotice onContinue={() => setSafety(false)} />;

  const short = f.raw_description.trim().length > 0 && f.raw_description.trim().length < 300;

  return (
    <form onSubmit={submit} className="mx-auto max-w-3xl space-y-6">
      <PageHeader title={t("intake.title")} subtitle={t("intake.subtitle")} />

      <Card className="space-y-3 border-accent/30 bg-accent-soft/40">
        <label className="flex items-start gap-2 text-sm">
          <input type="checkbox" className="mt-1" checked={assisted} onChange={(e) => setAssisted(e.target.checked)} />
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
              <input type="checkbox" className="mt-1" checked={desk.read_aloud_consent} onChange={(e) => setDesk({ ...desk, read_aloud_consent: e.target.checked })} />
              <span>
                I have read the privacy notice and the statement &ldquo;HakiLens gives legal information, not legal advice&rdquo; aloud to the person,
                in a language they understand, and they agreed to continue. The account and case belong to them.
              </span>
            </label>
          </div>
        )}
      </Card>

      <Card className="space-y-4">
        <div>
          <Label htmlFor="title" hint={t("intake.caseTitleHint")}>{t("intake.caseTitle")}</Label>
          <Input id="title" required maxLength={120} value={f.title} onChange={set("title")} />
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <Label htmlFor="type">{t("intake.caseType")}</Label>
            <Select id="type" required value={f.case_type} onChange={set("case_type")}>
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

      <Card className="space-y-2">
        <Label htmlFor="desc">{t("intake.describe")}</Label>
        <ul className="grid gap-x-4 text-xs text-muted sm:grid-cols-2">
          <li>• {t("intake.p1")}</li>
          <li>• {t("intake.p2")}</li>
          <li>• {t("intake.p3")}</li>
          <li>• {t("intake.p4")}</li>
          <li>• {t("intake.p5")}</li>
        </ul>
        <Textarea id="desc" required rows={10} value={f.raw_description} onChange={set("raw_description")} className="min-h-56" />
        <div className="flex justify-between text-xs">
          <span className={clsx(short ? "text-warn" : "text-muted")}>
            {short ? t("intake.short") : " "}
          </span>
          <span className="text-muted">{f.raw_description.length} {t("intake.chars")}</span>
        </div>
      </Card>

      <Card>
        <p className="text-sm font-medium">{t("intake.where")}</p>
        <p className="text-xs text-muted">{t("intake.whereHint")}</p>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          {STAGES.map((s) => (
            <button
              type="button"
              key={s}
              onClick={() => setF({ ...f, stage: s })}
              aria-pressed={f.stage === s}
              className={clsx(
                "rounded-lg border p-3 text-left transition",
                f.stage === s ? "border-brand bg-brand-soft ring-1 ring-brand" : "border-line bg-white hover:border-brand/50",
              )}
            >
              <p className="text-sm font-medium">{t(`stage.${s}.name`)}</p>
              <p className="mt-0.5 text-xs text-muted">{t(`stage.${s}.desc`)}</p>
            </button>
          ))}
        </div>
        <div className="mt-4 max-w-xs">
          <Label htmlFor="lang">{t("intake.lang")}</Label>
          <Select id="lang" value={f.language} onChange={set("language")}>
            <option value="en">English</option>
            <option value="sw">Kiswahili</option>
          </Select>
        </div>
      </Card>

      {error && <ErrorBox message={error} />}
      <div className="flex justify-end">
        <Button type="submit" disabled={loading}>{loading ? t("intake.saving") : t("intake.continue")}</Button>
      </div>
    </form>
  );
}
