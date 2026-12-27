"use client";
// Officer intake workbench: paste or upload, let the AI draft the structured complaint, check
// every field against the original words side by side, then register it. Nothing is saved until
// the officer confirms, and the AI never decides anything.
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import clsx from "clsx";
import { Badge, Breadcrumbs, Button, Card, ErrorBox, Input, Label, Select, Textarea } from "@/components/ui";
import { Working } from "@/components/Waiting";
import { api } from "@/lib/fetcher";
import { DEMO_INTAKE_EMAIL, DEMO_RECEIVED } from "@/lib/intake/demo";
import type { IntakeChannel, IntakeReview, ReviewedFact } from "@/lib/intake/review";
import type { DuplicateCandidate } from "@/lib/intake/server";

type ExtractResponse = {
  review: IntakeReview;
  contacts: { phones: string[]; emails: string[] };
  duplicates: DuplicateCandidate[];
  language: string;
  confidence: string;
  distress: boolean;
  model: string;
};
type DoneResponse = { complaintId: string; reference: string; dueDate: string | null; acknowledgement: { en: string; sw: string } };

type Row = { text: string; key: string | null };
type ChronRow = { date: string; fact: string; key: string | null };

const CHANNELS: { key: IntakeChannel; label: string; hint: string }[] = [
  { key: "email", label: "Email", hint: "Paste the whole email, headers included" },
  { key: "letter", label: "Letter", hint: "Upload a text PDF or paste the letter" },
  { key: "walk_in", label: "Walk-in", hint: "Type notes while the person is at the desk" },
  { key: "phone", label: "Phone", hint: "Type notes of the call" },
];

export default function IntakeWorkbench({ officerName, today, categories }: { officerName: string | null; today: string; categories: string[] }) {
  const [step, setStep] = useState<"input" | "review" | "done">("input");
  const [channel, setChannel] = useState<IntakeChannel>("email");
  const [receivedOn, setReceivedOn] = useState(today);
  const [text, setText] = useState("");
  const [fileName, setFileName] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const [ai, setAi] = useState<ExtractResponse | null>(null);
  const [selected, setSelected] = useState<string | null>(null);
  const [edited, setEdited] = useState<Set<string>>(new Set());
  const [contact, setContact] = useState({ name: "", phone: "", email: "", county: "" });
  const [advocate, setAdvocate] = useState({ name: "", lsk_number: "", firm: "" });
  const [caseType, setCaseType] = useState("");
  const [category, setCategory] = useState(categories[0]);
  const [chronology, setChronology] = useState<ChronRow[]>([]);
  const [issues, setIssues] = useState<Row[]>([]);
  const [documents, setDocuments] = useState<Row[]>([]);
  const [outcome, setOutcome] = useState({ text: "", key: null as string | null });
  const [missing, setMissing] = useState<string[]>([]);
  const [readBack, setReadBack] = useState(false);
  const [duplicates, setDuplicates] = useState<DuplicateCandidate[]>([]);
  const [done, setDone] = useState<DoneResponse | null>(null);

  const facts = useMemo(() => new Map((ai?.review.facts ?? []).map((f) => [f.key, f])), [ai]);
  const markEdited = (key: string | null) => key && setEdited((s) => new Set(s).add(key));

  async function uploadPdf(file: File) {
    setBusy("Reading the PDF…");
    setError(null);
    try {
      const fd = new FormData();
      fd.append("file", file);
      const r = await api<{ text: string; pages: number; truncated: boolean; file_name: string }>("/api/intake/pdf", { method: "POST", body: fd, wait: false });
      setText(r.text);
      setFileName(r.file_name);
      if (channel === "email") setChannel("letter");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function loadForm(r: ExtractResponse | null) {
    const f = r?.review.form;
    setContact({ name: f?.complainant.name ?? "", phone: r?.contacts.phones[0] ?? "", email: r?.contacts.emails[0] ?? "", county: f?.complainant.county ?? "" });
    setAdvocate({ name: f?.advocate.name ?? "", lsk_number: f?.advocate.lsk_number ?? "", firm: f?.advocate.firm ?? "" });
    setCaseType(f?.case_type ?? "");
    setCategory(f?.category && categories.includes(f.category) ? f.category : categories[0]);
    setChronology(f?.chronology.length ? f.chronology.map((c) => ({ ...c })) : [{ date: "", fact: "", key: null }]);
    setIssues(f?.issues_raised.length ? f.issues_raised.map((i) => ({ text: i.text, key: i.key })) : [{ text: "", key: null }]);
    setDocuments(f?.documents_list.map((d) => ({ text: d.text, key: d.key })) ?? []);
    setOutcome({ text: f?.outcome_sought ?? "", key: f?.outcome_key ?? null });
    setMissing(r?.review.missing ?? []);
    setDuplicates(r?.duplicates ?? []);
    setEdited(new Set());
    setSelected(null);
  }

  async function extract() {
    setBusy("Reading the message. This usually takes 10 to 30 seconds…");
    setError(null);
    try {
      const r = await api<ExtractResponse>("/api/intake/extract", { method: "POST", json: { channel, received_on: receivedOn, text }, wait: false });
      setAi(r);
      loadForm(r);
      setStep("review");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  function byHand() {
    setAi(null);
    loadForm(null);
    setStep("review");
  }

  async function recheckDuplicates() {
    setBusy("Checking for duplicates…");
    try {
      const r = await api<{ duplicates: DuplicateCandidate[] }>("/api/intake/duplicates", {
        method: "POST",
        wait: false,
        json: {
          advocate_lsk: advocate.lsk_number || null,
          advocate_name: advocate.name || null,
          phone: contact.phone || null,
          email: contact.email || null,
          category,
          issues: issues.map((i) => i.text).filter(Boolean),
          facts: chronology.map((c) => c.fact).filter(Boolean),
        },
      });
      setDuplicates(r.duplicates);
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  async function confirm() {
    setBusy("Registering the complaint…");
    setError(null);
    try {
      const r = await api<DoneResponse>("/api/intake", {
        method: "POST",
        wait: false,
        json: {
          channel,
          received_on: receivedOn,
          source_text: text,
          file_name: fileName,
          read_back: readBack,
          contact: { name: contact.name || null, phone: contact.phone || null, email: contact.email || null, county: contact.county || null },
          advocate: { name: advocate.name || null, lsk_number: advocate.lsk_number || null, firm: advocate.firm || null },
          case_type: caseType || null,
          category,
          chronology: chronology.map(({ date, fact }) => ({ date, fact })),
          issues_raised: issues.map((i) => i.text).filter((t) => t.trim()),
          documents_list: documents.map((d) => d.text).filter((t) => t.trim()),
          outcome_sought: outcome.text,
          missing_information: missing.filter((m) => m.trim()),
          facts_verified: ai?.review.verifiedCount ?? 0,
          facts_total: ai?.review.totalCount ?? 0,
        },
      });
      setDone(r);
      setStep("done");
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  const crumbs = <Breadcrumbs items={[{ label: "Queue", href: "/acc" }, { label: "New intake" }]} />;

  if (step === "done" && done) return <DoneView done={done} crumbs={crumbs} />;

  if (step === "input") {
    return (
      <div className="space-y-4">
        {crumbs}
        <div>
          <h1 className="font-serif text-2xl font-semibold">Register a complaint received outside the portal</h1>
          <p className="text-sm text-muted">Paste an email, upload a text PDF of a letter, or type notes of a walk-in or call. The AI drafts the structured complaint and shows where each fact came from. Nothing is saved until you confirm.</p>
          <p className="text-xs text-muted">The text is sent to an AI service outside Kenya, with phone numbers, emails and ID numbers removed first. Let the complainant know when you acknowledge their complaint.</p>
        </div>
        <Card className="space-y-4">
          <div>
            <Label>How did the ACC receive it?</Label>
            <div className="grid gap-2 sm:grid-cols-4">
              {CHANNELS.map((c) => (
                <button key={c.key} type="button" onClick={() => setChannel(c.key)} aria-pressed={channel === c.key}
                  className={clsx("rounded-lg border p-3 text-left text-sm", channel === c.key ? "border-brand bg-brand-soft" : "border-line hover:border-brand/50")}>
                  <span className="font-medium">{c.label}</span>
                  <span className="block text-xs text-muted">{c.hint}</span>
                </button>
              ))}
            </div>
          </div>
          <div className="max-w-xs">
            <Label htmlFor="received" hint="The date on the email or letter, or today for a walk-in. The 30-day clock starts from this date.">Date received</Label>
            <Input id="received" type="date" max={today} value={receivedOn} onChange={(e) => setReceivedOn(e.target.value)} />
          </div>
          <div>
            <Label htmlFor="text" hint="Contact details are hidden from the AI; you add them in the next step.">{channel === "walk_in" || channel === "phone" ? "Your notes" : "The message"}</Label>
            <Textarea id="text" className="min-h-72 font-mono text-xs" value={text} onChange={(e) => { setText(e.target.value); if (fileName) setFileName(null); }} placeholder="Paste here" />
            <div className="mt-2 flex flex-wrap items-center gap-3 text-sm">
              <label className="cursor-pointer text-brand underline">
                Upload a text PDF
                <input type="file" accept="application/pdf" className="sr-only" onChange={(e) => e.target.files?.[0] && uploadPdf(e.target.files[0])} />
              </label>
              {fileName && <Badge>{fileName}</Badge>}
              <button type="button" className="text-muted underline" onClick={() => { setChannel("email"); setText(DEMO_INTAKE_EMAIL); setFileName(null); if (DEMO_RECEIVED <= today) setReceivedOn(DEMO_RECEIVED); }}>Load a demo email</button>
              <span className="text-xs text-muted">Photos of letters are not supported yet.</span>
            </div>
          </div>
          {error && <ErrorBox message={error} />}
          {busy ? <Working label={busy} /> : (
            <div className="flex flex-wrap gap-2">
              <Button disabled={text.trim().length < 40} onClick={extract}>Draft with AI</Button>
              <Button variant="secondary" disabled={text.trim().length < 20} onClick={byHand}>Fill in by hand</Button>
            </div>
          )}
        </Card>
      </div>
    );
  }

  // ---------- review ----------
  const factFor = (key: string | null) => (key ? facts.get(key) ?? null : null);
  const likelyDupes = duplicates.filter((d) => d.likely);
  const canConfirm = issues.some((i) => i.text.trim()) && (contact.phone.trim() || contact.email.trim()) && !busy;

  return (
    <div className="space-y-4">
      {crumbs}
      <div className="flex flex-wrap items-end justify-between gap-2">
        <div>
          <h1 className="font-serif text-2xl font-semibold">Check the draft complaint</h1>
          <p className="text-sm text-muted">Tap a field&apos;s evidence chip to see the words it came from. Edit anything; the original text is kept as received.</p>
        </div>
        <Button variant="secondary" size="sm" onClick={() => setStep("input")}>Back to the message</Button>
      </div>

      <div className="grid gap-4 lg:grid-cols-2">
        <SourcePanel text={text} fact={factFor(selected)} />

        <div className="space-y-4">
          <Card className="space-y-3">
            <h2 className="font-semibold">Checks</h2>
            {ai ? (
              <p className="text-sm">
                <strong>{ai.review.verifiedCount} of {ai.review.totalCount}</strong> extracted facts were found word for word in the text.
                {ai.review.totalCount - ai.review.verifiedCount > 0 && <> The rest are marked <Badge tone="warn">not found in the text</Badge>: check them before registering.</>}
              </p>
            ) : (
              <p className="text-sm text-muted">Filled in by hand: no AI checks.</p>
            )}
            {ai?.distress && (
              <p className="rounded-lg bg-danger-soft p-2 text-sm text-danger">The message mentions danger or distress. Consider calling the complainant today and sharing emergency contacts (999 or 112; GBV helpline 1195).</p>
            )}
            {ai?.review.flags.map((f) => <p key={f.kind} className="rounded-lg bg-warn-soft p-2 text-sm text-warn">{f.message}</p>)}
            {likelyDupes.length > 0 && (
              <div className="rounded-lg bg-warn-soft p-2 text-sm text-warn">
                <p className="font-medium">Possible duplicate</p>
                <ul className="mt-1 space-y-1">
                  {likelyDupes.map((d) => (
                    <li key={d.id}>
                      This looks like <Link className="underline" href={`/acc/complaints/${d.id}`} target="_blank">{d.reference_number}</Link>
                      {d.received_at && <>, received {new Date(d.received_at).toLocaleDateString("en-KE", { day: "numeric", month: "short" })}</>}
                      {" "}({[d.same_contact && "same phone or email", d.same_advocate && "same LSK number", d.similarity != null && `${Math.round(d.similarity * 100)}% similar wording`].filter(Boolean).join(", ")}, via {d.intake_channel.replace("_", "-")}).
                    </li>
                  ))}
                </ul>
              </div>
            )}
            {duplicates.length > 0 && likelyDupes.length === 0 && (
              <p className="text-xs text-muted">Nearest existing complaints: {duplicates.slice(0, 3).map((d) => `${d.reference_number}${d.similarity != null ? ` (${Math.round(d.similarity * 100)}%)` : ""}`).join(", ")}. None looks like the same complaint.</p>
            )}
            <Button size="sm" variant="ghost" disabled={!!busy} onClick={recheckDuplicates}>Check for duplicates again</Button>
          </Card>

          <Card className="space-y-3">
            <h2 className="font-semibold">Complainant <span className="text-xs font-normal text-muted">(no HakiLens account; the ACC updates them by phone or email)</span></h2>
            <div className="grid gap-3 sm:grid-cols-2">
              <Field label="Name" value={contact.name} onChange={(v) => setContact({ ...contact, name: v })} fact={factFor("complainant_name")} edited={edited.has("complainant_name")} onEdit={() => markEdited("complainant_name")} onShow={setSelected} />
              <Field label="County" value={contact.county} onChange={(v) => setContact({ ...contact, county: v })} fact={factFor("county")} edited={edited.has("county")} onEdit={() => markEdited("county")} onShow={setSelected} />
              <Field label="Phone" value={contact.phone} onChange={(v) => setContact({ ...contact, phone: v })} hint={ai?.contacts.phones.length ? "Found in the text" : undefined} />
              <Field label="Email" value={contact.email} onChange={(v) => setContact({ ...contact, email: v })} hint={ai?.contacts.emails.length ? "Found in the text" : undefined} />
            </div>
          </Card>

          <Card className="space-y-3">
            <h2 className="font-semibold">Advocate</h2>
            <div className="grid gap-3 sm:grid-cols-3">
              <Field label="Name" value={advocate.name} onChange={(v) => setAdvocate({ ...advocate, name: v })} fact={factFor("advocate_name")} edited={edited.has("advocate_name")} onEdit={() => markEdited("advocate_name")} onShow={setSelected} />
              <Field label="LSK number" value={advocate.lsk_number} onChange={(v) => setAdvocate({ ...advocate, lsk_number: v })} fact={factFor("advocate_lsk")} edited={edited.has("advocate_lsk")} onEdit={() => markEdited("advocate_lsk")} onShow={setSelected} placeholder="Not found in the text" />
              <Field label="Firm" value={advocate.firm} onChange={(v) => setAdvocate({ ...advocate, firm: v })} fact={factFor("advocate_firm")} edited={edited.has("advocate_firm")} onEdit={() => markEdited("advocate_firm")} onShow={setSelected} />
            </div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <Label htmlFor="cat" hint="AI suggestion; you decide">Category</Label>
                <Select id="cat" value={category} onChange={(e) => setCategory(e.target.value)}>{categories.map((c) => <option key={c}>{c}</option>)}</Select>
              </div>
              <Field label="Type of matter" value={caseType} onChange={setCaseType} placeholder="For example Land" />
            </div>
            {ai && ai.review.form.amounts.length > 0 && (
              <p className="flex flex-wrap items-center gap-2 text-sm">Amounts mentioned:
                {ai.review.facts.filter((f) => f.key.startsWith("amount_")).map((f) => <Evidence key={f.key} fact={f} label={`KES ${f.value}`} onShow={setSelected} />)}
              </p>
            )}
          </Card>

          <Card className="space-y-3">
            <h2 className="font-semibold">What happened <span className="text-xs font-normal text-muted">(as received, not confirmed by the complainant)</span></h2>
            {chronology.map((c, i) => (
              <div key={i} className="grid gap-2 sm:grid-cols-[130px_1fr_auto]">
                <Input aria-label="Date" value={c.date} placeholder="YYYY-MM-DD" onChange={(e) => { markEdited(c.key); setChronology(chronology.map((x, j) => (j === i ? { ...x, date: e.target.value } : x))); }} />
                <div className="space-y-1">
                  <Textarea aria-label="Fact" className="min-h-16" value={c.fact} onChange={(e) => { markEdited(c.key); setChronology(chronology.map((x, j) => (j === i ? { ...x, fact: e.target.value } : x))); }} />
                  {factFor(c.key) && <Evidence fact={factFor(c.key)!} edited={!!c.key && edited.has(c.key)} onShow={setSelected} />}
                </div>
                <button type="button" aria-label="Remove event" className="self-start text-sm text-muted hover:text-danger" onClick={() => setChronology(chronology.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setChronology([...chronology, { date: "", fact: "", key: null }])}>Add an event</Button>
          </Card>

          <ListCard title="Issues raised" rows={issues} setRows={setIssues} facts={facts} edited={edited} markEdited={markEdited} onShow={setSelected} />
          <ListCard title="Documents mentioned" rows={documents} setRows={setDocuments} facts={facts} edited={edited} markEdited={markEdited} onShow={setSelected} />

          <Card className="space-y-2">
            <Label htmlFor="outcome">Outcome sought</Label>
            <Textarea id="outcome" value={outcome.text} onChange={(e) => { markEdited(outcome.key); setOutcome({ ...outcome, text: e.target.value }); }} />
            {factFor(outcome.key) && <Evidence fact={factFor(outcome.key)!} edited={!!outcome.key && edited.has(outcome.key)} onShow={setSelected} />}
          </Card>

          <Card className="space-y-2">
            <h2 className="font-semibold">Missing information to ask for</h2>
            {missing.map((m, i) => (
              <div key={i} className="flex gap-2">
                <Input value={m} onChange={(e) => setMissing(missing.map((x, j) => (j === i ? e.target.value : x)))} />
                <button type="button" className="text-sm text-muted hover:text-danger" onClick={() => setMissing(missing.filter((_, j) => j !== i))}>Remove</button>
              </div>
            ))}
            <Button size="sm" variant="ghost" onClick={() => setMissing([...missing, ""])}>Add an item</Button>
          </Card>

          <Card className="space-y-3">
            {(channel === "walk_in" || channel === "phone") && (
              <label className="flex items-start gap-2 text-sm">
                <input type="checkbox" className="mt-1" checked={readBack} onChange={(e) => setReadBack(e.target.checked)} />
                <span>I read this summary back to the complainant and they agreed it is what they told me.</span>
              </label>
            )}
            <p className="text-xs text-muted">Registering creates a complaint with a reference number. Triage and the similar-complaints check then run as for portal complaints. {officerName ? `Registered by ${officerName}.` : ""}</p>
            {error && <ErrorBox message={error} />}
            {busy ? <Working label={busy} /> : (
              <Button disabled={!canConfirm} onClick={confirm}>Register complaint</Button>
            )}
            {!canConfirm && !busy && <p className="text-xs text-muted">Add at least one issue and a phone number or email address.</p>}
          </Card>
        </div>
      </div>
    </div>
  );
}

function SourcePanel({ text, fact }: { text: string; fact: ReviewedFact | null }) {
  const markRef = useRef<HTMLElement>(null);
  useEffect(() => {
    markRef.current?.scrollIntoView({ block: "center", behavior: "smooth" });
  }, [fact]);
  const span = fact?.span;
  return (
    <Card className="lg:sticky lg:top-20 lg:max-h-[calc(100vh-6rem)] lg:overflow-auto">
      <div className="mb-2 flex items-center justify-between">
        <h2 className="font-semibold">Original, as received</h2>
        {fact && <span className="text-xs text-muted">{fact.span ? `Showing: ${fact.label}` : `${fact.label}: not found in the text`}</span>}
      </div>
      <pre className="whitespace-pre-wrap break-words font-mono text-xs leading-relaxed">
        {span ? (
          <>
            {text.slice(0, span.start)}
            <mark ref={markRef} className={clsx("rounded px-0.5", fact?.verified ? "bg-accent-soft" : "bg-warn-soft")}>{text.slice(span.start, span.end)}</mark>
            {text.slice(span.end)}
          </>
        ) : (
          text
        )}
      </pre>
    </Card>
  );
}

function Evidence({ fact, edited, label, onShow }: { fact: ReviewedFact; edited?: boolean; label?: string; onShow: (k: string) => void }) {
  return (
    <button type="button" onClick={() => onShow(fact.key)}
      className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs", fact.verified ? "bg-accent-soft text-accent" : "bg-warn-soft text-warn")}
      title={fact.quote ?? undefined}>
      {label ? `${label}: ` : ""}{fact.verified ? "found in the text" : "not found in the text"}{edited ? " · edited" : ""} · show
    </button>
  );
}

function Field(p: {
  label: string;
  value: string;
  onChange: (v: string) => void;
  fact?: ReviewedFact | null;
  edited?: boolean;
  onEdit?: () => void;
  onShow?: (k: string) => void;
  hint?: string;
  placeholder?: string;
}) {
  const id = `f-${p.label.replace(/\W+/g, "-").toLowerCase()}`;
  return (
    <div>
      <Label htmlFor={id} hint={p.hint}>{p.label}</Label>
      <Input id={id} value={p.value} placeholder={p.placeholder} onChange={(e) => { p.onEdit?.(); p.onChange(e.target.value); }} />
      {p.fact && p.onShow && <div className="mt-1"><Evidence fact={p.fact} edited={p.edited} onShow={p.onShow} /></div>}
    </div>
  );
}

function ListCard({ title, rows, setRows, facts, edited, markEdited, onShow }: {
  title: string;
  rows: Row[];
  setRows: (r: Row[]) => void;
  facts: Map<string, ReviewedFact>;
  edited: Set<string>;
  markEdited: (k: string | null) => void;
  onShow: (k: string) => void;
}) {
  return (
    <Card className="space-y-2">
      <h2 className="font-semibold">{title}</h2>
      {rows.length === 0 && <p className="text-sm text-muted">None.</p>}
      {rows.map((r, i) => (
        <div key={i} className="space-y-1">
          <div className="flex gap-2">
            <Input aria-label={title} value={r.text} onChange={(e) => { markEdited(r.key); setRows(rows.map((x, j) => (j === i ? { ...x, text: e.target.value } : x))); }} />
            <button type="button" className="text-sm text-muted hover:text-danger" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</button>
          </div>
          {r.key && facts.get(r.key) && <Evidence fact={facts.get(r.key)!} edited={edited.has(r.key)} onShow={onShow} />}
        </div>
      ))}
      <Button size="sm" variant="ghost" onClick={() => setRows([...rows, { text: "", key: null }])}>Add</Button>
    </Card>
  );
}

function DoneView({ done, crumbs }: { done: DoneResponse; crumbs: React.ReactNode }) {
  const [lang, setLang] = useState<"en" | "sw">("en");
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-4">
      {crumbs}
      <Card className="space-y-2">
        <p className="text-sm text-muted">Complaint registered</p>
        <p className="font-mono text-3xl font-semibold">{done.reference}</p>
        {done.dueDate && <p className="text-sm">Due {new Date(`${done.dueDate}T12:00:00+03:00`).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric" })}, counted from the date received.</p>}
        <p className="text-sm text-muted">AI triage and the similar-complaints check are running now and will appear on the complaint.</p>
      </Card>
      <Card className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="font-semibold">Acknowledgement draft</h2>
          <div className="flex gap-1">
            <Button size="sm" variant={lang === "en" ? "primary" : "secondary"} onClick={() => setLang("en")}>English</Button>
            <Button size="sm" variant={lang === "sw" ? "primary" : "secondary"} onClick={() => setLang("sw")}>Kiswahili</Button>
          </div>
        </div>
        <p className="text-xs text-muted">Written from a fixed template, not by the AI. Copy it into your reply; HakiLens does not send anything.</p>
        <Textarea readOnly className="min-h-64 font-mono text-xs" value={done.acknowledgement[lang]} />
        <Button size="sm" variant="secondary" onClick={async () => { await navigator.clipboard.writeText(done.acknowledgement[lang]); setCopied(true); }}>{copied ? "Copied" : "Copy"}</Button>
      </Card>
      <div className="flex flex-wrap gap-2">
        <Link href={`/acc/complaints/${done.complaintId}`} className="inline-flex min-h-10 items-center rounded-lg bg-brand px-4 text-sm font-medium text-on-brand">Open the complaint</Link>
        <a href="/acc/intake/new" className="inline-flex min-h-10 items-center rounded-lg border border-line px-4 text-sm">Register another</a>
      </div>
    </div>
  );
}
