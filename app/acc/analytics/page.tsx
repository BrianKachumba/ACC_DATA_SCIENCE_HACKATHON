// 11.7 Analytics (supervisor only).
import { requirePageRole } from "@/lib/auth/roles";
import { loadAnalytics, loadThemes } from "@/lib/analytics-loader";
import EmergingIssues from "./EmergingIssues";
import { Card, PageHeader } from "@/components/ui";
import { STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";
import Charts from "./Charts";
import QueueSimulator from "./QueueSimulator";
import { SupervisorWarnings } from "../SupervisorWarnings";

export default async function AnalyticsPage() {
  const { supabase } = await requirePageRole(["supervisor"]);
  const [a, themes] = await Promise.all([loadAnalytics(supabase), loadThemes(supabase)]);
  const byStatus = a.byStatus.map((s) => ({ ...s, name: STATUS_LABELS[s.name as ComplaintStatus] ?? s.name }));

  return (
    <div className="space-y-6">
      <PageHeader title="Analytics" subtitle="Complaints received. A complaint is an allegation, not a finding." />
      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
        <Stat label="Complaints received" value={a.total} />
        <Stat label="Open" value={a.open} />
        <Stat label="Overdue" value={a.overdue} />
        <Stat label="Avg days to first officer action" value={a.avgDaysToFirstAction ?? "—"} />
        <Stat label="Avg days from receipt to registration (email, letter, walk-in)" value={a.avgDaysReceiptToRegistration ?? "—"} />
      </div>
      {a.warnings.length > 0 && <SupervisorWarnings warnings={a.warnings} />}
      <Charts
        sets={[
          { title: "Complaints by category", data: a.byCategory, horizontal: true },
          { title: "Complaints per month", data: a.perMonth },
          { title: "Status breakdown", data: byStatus, horizontal: true },
          { title: "Ageing of open complaints", data: a.ageing },
          { title: "Completeness score (latest AI triage)", data: a.completeness },
          { title: "Complaints by county", data: a.byCounty.slice(0, 10), horizontal: true },
          { title: "How complaints reached the ACC", data: a.byChannel, horizontal: true },
        ]}
      />
      <EmergingIssues result={themes} />
      <QueueSimulator />
      <Card>
        <h2 className="font-serif text-lg font-semibold">Repeat complaints received about the same advocate</h2>
        <p className="text-xs text-muted">Matched by a well-formed LSK number, taken from the complainant\u2019s own words or the case record, never guessed by the AI. These are complaints received, not findings. Visible to supervisors only.</p>
        {a.repeatAdvocates.length === 0 ? (
          <p className="mt-3 text-sm text-muted">No advocate has more than one complaint received.</p>
        ) : (
          <table className="mt-3 text-sm">
            <thead className="text-left text-xs text-muted"><tr><th className="pr-6">LSK number</th><th>Complaints received</th></tr></thead>
            <tbody>{a.repeatAdvocates.map((r) => <tr key={r.name}><td className="pr-6 font-mono">{r.name}</td><td>{r.value}</td></tr>)}</tbody>
          </table>
        )}
      </Card>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: number | string }) {
  return (
    <Card className="p-4">
      <p className="text-xs text-muted">{label}</p>
      <p className="mt-1 text-3xl font-semibold">{value}</p>
    </Card>
  );
}
