// Admin: manage roles and the knowledge base. Not a routine viewer of case content.
import { requirePageRole } from "@/lib/auth/roles";
import { Badge, Card, PageHeader } from "@/components/ui";
import AdminForms from "./AdminForms";

export default async function AdminPage() {
  const { supabase } = await requirePageRole(["admin"]);
  const { data: docs } = await supabase.from("kb_documents").select("id, title, doc_type, status, source_url, effective_date").order("title");
  const { data: counts } = await supabase.from("kb_chunks").select("document_id");
  const n = new Map<string, number>();
  for (const c of counts ?? []) n.set(c.document_id, (n.get(c.document_id) ?? 0) + 1);

  return (
    <div className="space-y-6">
      <PageHeader title="Admin" subtitle="Roles and knowledge base." />
      <AdminForms />
      <Card>
        <h2 className="font-serif text-lg font-semibold">Knowledge base ({docs?.length ?? 0} documents)</h2>
        <table className="mt-3 w-full text-sm">
          <thead className="text-left text-xs text-muted"><tr><th>Title</th><th>Type</th><th>Status</th><th>Chunks</th></tr></thead>
          <tbody>
            {(docs ?? []).map((d) => (
              <tr key={d.id} className="border-t border-line">
                <td className="py-1.5">{d.source_url ? <a className="text-brand underline" href={d.source_url} target="_blank" rel="noreferrer">{d.title}</a> : d.title}</td>
                <td>{d.doc_type}</td>
                <td><Badge tone={d.status === "current" ? "brand" : "warn"}>{d.status}</Badge></td>
                <td>{n.get(d.id) ?? 0}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
