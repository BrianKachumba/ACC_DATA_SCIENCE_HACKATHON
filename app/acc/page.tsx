// 11.2 Dashboard home: KPI cards, queue with tabs, search, filters, sort.
// Default sort: overdue first, then urgency, then oldest.
import Link from "next/link";
import { supervisorWarnings } from "@/lib/warnings";
import { SupervisorWarnings } from "./SupervisorWarnings";
import { requirePageRole } from "@/lib/auth/roles";
import { Card, PageHeader } from "@/components/ui";
import QueueTable, { type QueueRow } from "./QueueTable";
import { COMPLAINT_CATEGORIES, daysUntil, effectiveDueDate, isOverdue, isPaused, nairobiDay } from "@/lib/config/acc";
import { COMPLAINT_STATUSES, STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";
import { KENYA_COUNTIES } from "@/lib/config/stages";
import { CHANNEL_LABELS } from "@/lib/analytics";

type Row = {
  id: string;
  reference_number: string;
  category: string | null;
  status: ComplaintStatus;
  submitted_at: string;
  due_date: string | null;
  clock_paused_at: string | null;
  assigned_officer_id: string | null;
  intake_channel: string | null;
  received_at: string | null;
  structured_json: { complainant_details?: { name?: string | null; county?: string | null }; advocate_details?: { name?: string | null; lsk_number?: string | null } };
};
type Triage = { complaint_id: string; urgency: "low" | "medium" | "high"; completeness_score: number; suggested_category: string; created_at: string };

const URG = { high: 3, medium: 2, low: 1 } as const;

export default async function AccDashboard({ searchParams }: { searchParams: Promise<Record<string, string | undefined>> }) {
  const sp = await searchParams;
  const { supabase, user, profile } = await requirePageRole(["officer", "supervisor"]);

  const [{ data: complaints }, { data: triage }, { data: staff }] = await Promise.all([
    supabase
      .from("complaints")
      .select("id, reference_number, category, status, submitted_at, due_date, clock_paused_at, assigned_officer_id, intake_channel, received_at, structured_json")
      .neq("status", "draft")
      .limit(1000),
    supabase.from("triage_results").select("complaint_id, urgency, completeness_score, suggested_category, created_at").order("created_at", { ascending: true }),
    supabase.from("profiles").select("id, full_name").in("role", ["officer", "supervisor"]),
  ]);
  const rows = (complaints ?? []) as Row[];
  const latestTriage = new Map<string, Triage>();
  for (const t of (triage ?? []) as Triage[]) latestTriage.set(t.complaint_id, t);
  const staffName = new Map((staff ?? []).map((s) => [s.id, s.full_name ?? "Staff"]));

  const today = new Date();
  const monthStart = today.toISOString().slice(0, 7);
  const kpis = [
    { label: "New, no officer", value: rows.filter((r) => !r.assigned_officer_id && r.status === "submitted").length, href: "/acc?tab=unassigned&status=submitted" },
    { label: "Under review", value: rows.filter((r) => r.status === "under_review").length, href: "/acc?status=under_review" },
    { label: "Waiting for information", value: rows.filter((r) => r.status === "info_requested").length, href: "/acc?status=info_requested" },
    { label: "Overdue", value: rows.filter((r) => isOverdue(r, today)).length, tone: "danger", href: "/acc?sort=due" },
    { label: "Resolved this month", value: rows.filter((r) => r.status === "resolved" && r.submitted_at.slice(0, 7) === monthStart).length, href: "/acc?status=resolved" },
  ];

  // Supervisors only: several complaints of one kind naming the same advocate recently.
  const warnings = profile.role === "supervisor" ? supervisorWarnings(rows, today) : [];

  const tab = sp.tab ?? "all";
  const q = (sp.q ?? "").trim().toLowerCase();
  let list = rows.filter((r) => {
    if (tab === "mine" && r.assigned_officer_id !== user.id) return false;
    if (tab === "unassigned" && r.assigned_officer_id) return false;
    if (sp.status && r.status !== sp.status) return false;
    if (sp.category && (r.category ?? latestTriage.get(r.id)?.suggested_category) !== sp.category) return false;
    if (sp.urgency && latestTriage.get(r.id)?.urgency !== sp.urgency) return false;
    if (sp.county && r.structured_json?.complainant_details?.county !== sp.county) return false;
    if (sp.channel && (r.intake_channel ?? "portal") !== sp.channel) return false;
    if (sp.from && nairobiDay(r.submitted_at) < sp.from) return false;
    if (sp.to && nairobiDay(r.submitted_at) > sp.to) return false;
    if (q) {
      const hay = `${r.reference_number} ${r.structured_json?.complainant_details?.name ?? ""} ${r.structured_json?.advocate_details?.name ?? ""} ${r.structured_json?.advocate_details?.lsk_number ?? ""}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const sort = sp.sort ?? "default";
  list = list.sort((a, b) => {
    if (sort === "submitted") return b.submitted_at.localeCompare(a.submitted_at);
    if (sort === "due") return (effectiveDueDate(a, today) ?? "9999").localeCompare(effectiveDueDate(b, today) ?? "9999");
    if (sort === "completeness") return (latestTriage.get(a.id)?.completeness_score ?? 101) - (latestTriage.get(b.id)?.completeness_score ?? 101);
    if (sort === "reference") return a.reference_number.localeCompare(b.reference_number);
    const o = Number(isOverdue(b, today)) - Number(isOverdue(a, today));
    if (o) return o;
    const u = (URG[latestTriage.get(b.id)?.urgency ?? "low"] ?? 0) - (URG[latestTriage.get(a.id)?.urgency ?? "low"] ?? 0);
    if (u) return u;
    return a.submitted_at.localeCompare(b.submitted_at);
  });

  const qs = (patch: Record<string, string | undefined>) => {
    const p = new URLSearchParams(Object.entries({ ...sp, ...patch }).filter(([, v]) => v) as [string, string][]);
    return `/acc?${p.toString()}`;
  };

  const tableRows: QueueRow[] = list.map((r) => {
    const t = latestTriage.get(r.id);
    return {
      id: r.id,
      reference: r.reference_number,
      category: r.category ?? t?.suggested_category ?? "—",
      categoryIsAi: !r.category && !!t,
      submitted: new Date(r.received_at ?? r.submitted_at).toLocaleDateString("en-KE", { day: "numeric", month: "short", year: "numeric" }),
      urgency: t?.urgency ?? null,
      completeness: t ? t.completeness_score : null,
      status: STATUS_LABELS[r.status],
      dueIn: daysUntil(effectiveDueDate(r, today), today),
      officer: r.assigned_officer_id ? (staffName.get(r.assigned_officer_id) ?? "Staff") : null,
      due: effectiveDueDate(r, today),
      overdue: isOverdue(r, today),
      paused: isPaused(r),
      channel: CHANNEL_LABELS[r.intake_channel ?? "portal"] ?? "Portal",
    };
  });
  const counts: Record<string, number> = { all: rows.length, unassigned: rows.filter((r) => !r.assigned_officer_id).length, mine: rows.filter((r) => r.assigned_officer_id === user.id).length };
  const moreFilters = !!(sp.category || sp.county || sp.from || sp.to || sp.channel);
  const ctl = "min-h-10 rounded-lg border border-line bg-card px-3 py-2 text-sm text-ink";

  return (
    <div className="space-y-6">
      <PageHeader
        title="Complaints queue"
        action={<Link href="/acc/intake/new" className="inline-flex min-h-11 items-center rounded-lg bg-brand px-5 font-semibold text-on-brand hover:bg-brand-dark">New intake</Link>}
      />

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-5">
        {kpis.map((k) => {
          const late = k.tone === "danger" && k.value > 0;
          return (
            <Link key={k.label} href={k.href} className={`flex flex-col-reverse justify-end rounded-2xl px-4 py-3.5 ring-1 transition max-sm:last:col-span-2 ${late ? "bg-flag-red text-white ring-flag-red hover:bg-flag-red/90" : "bg-card ring-line hover:ring-brand"}`}>
              <span className={`mt-1 text-sm ${late ? "" : "text-muted"}`}>{k.label}</span>
              <span className="text-4xl font-semibold tabular">{k.value}</span>
            </Link>
          );
        })}
      </div>

      {warnings.length > 0 && <SupervisorWarnings warnings={warnings} />}

      <Card className="space-y-4 p-4 sm:p-5">
        <div role="tablist" aria-label="Queue" className="flex gap-6 border-b border-line">
          {[["all", "All"], ["unassigned", "No officer"], ["mine", "My cases"]].map(([k, l]) => (
            <Link
              key={k}
              href={qs({ tab: k })}
              role="tab"
              aria-selected={tab === k}
              className={`-mb-px whitespace-nowrap border-b-[3px] px-1 pb-2.5 text-[15px] ${tab === k ? "border-brand font-semibold text-ink" : "border-transparent text-muted hover:text-ink"}`}
            >
              {l} <span className="tabular">{counts[k]}</span>
            </Link>
          ))}
        </div>
        <form className="space-y-2" action="/acc">
          <input type="hidden" name="tab" value={tab} />
          <div className="flex flex-wrap gap-2">
            <input name="q" defaultValue={sp.q} placeholder="Search reference, name or LSK number" aria-label="Search by reference or name" className={`${ctl} min-w-56 flex-1`} />
            <select name="status" defaultValue={sp.status ?? ""} aria-label="Status" className={`${ctl} max-sm:flex-1`}>
              <option value="">Any status</option>
              {COMPLAINT_STATUSES.filter((s) => s !== "draft").map((s) => <option key={s} value={s}>{STATUS_LABELS[s]}</option>)}
            </select>
            <select name="urgency" defaultValue={sp.urgency ?? ""} aria-label="Urgency" className={`${ctl} max-sm:flex-1`}>
              <option value="">Any urgency</option>
              <option value="high">High</option><option value="medium">Medium</option><option value="low">Low</option>
            </select>
            <select name="sort" defaultValue={sort} aria-label="Sort" className={`${ctl} max-sm:w-full`}>
              <option value="default">Sort: overdue, urgency, oldest</option>
              <option value="submitted">Sort: newest first</option>
              <option value="due">Sort: due date</option>
              <option value="completeness">Sort: least complete</option>
              <option value="reference">Sort: reference</option>
            </select>
            <button className="min-h-10 rounded-lg bg-brand px-4 text-sm font-medium text-on-brand hover:bg-brand-dark">Apply</button>
            <Link href="/acc" className="inline-flex min-h-10 items-center px-2 text-sm text-muted underline">Clear</Link>
          </div>
          <details open={moreFilters} className="text-sm">
            <summary className="cursor-pointer text-muted hover:text-ink">More filters</summary>
            <div className="mt-2 flex flex-wrap gap-2">
              <select name="category" defaultValue={sp.category ?? ""} aria-label="Category" className={ctl}>
                <option value="">Any category</option>
                {COMPLAINT_CATEGORIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select name="county" defaultValue={sp.county ?? ""} aria-label="County" className={ctl}>
                <option value="">Any county</option>
                {KENYA_COUNTIES.map((c) => <option key={c}>{c}</option>)}
              </select>
              <select name="channel" defaultValue={sp.channel ?? ""} aria-label="Received by" className={ctl}>
                <option value="">Any channel</option>
                {Object.entries(CHANNEL_LABELS).map(([k, l]) => <option key={k} value={k}>{l}</option>)}
              </select>
              <label className="flex items-center gap-2 text-muted">From <input type="date" name="from" defaultValue={sp.from} className={ctl} /></label>
              <label className="flex items-center gap-2 text-muted">To <input type="date" name="to" defaultValue={sp.to} className={ctl} /></label>
            </div>
          </details>
        </form>

        <QueueTable rows={tableRows} />
      </Card>
    </div>
  );
}
