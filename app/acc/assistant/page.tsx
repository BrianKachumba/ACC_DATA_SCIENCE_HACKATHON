// The supervisor's assistant: today's briefing, questions in plain words, and everything that waits
// for a decision (the agent's proposals and letters officers have asked about).
import { requirePageRole } from "@/lib/auth/roles";
import { PageHeader } from "@/components/ui";
import { loadOffice } from "@/lib/office/load";
import { newContext, runTool } from "@/lib/office/tools";
import { describe } from "@/lib/office/answer";
import Assistant, { type LetterWaiting, type ProposalRow, type RunRow } from "./Assistant";

export const metadata = { title: "Assistant" };
export const dynamic = "force-dynamic";

export default async function AssistantPage() {
  const { supabase } = await requirePageRole(["supervisor"]);
  const office = await loadOffice();
  const today = runTool("office_today", {}, newContext(office));
  const [{ data: proposals }, { data: letters }, { data: runs }] = await Promise.all([
    supabase.from("agent_proposals").select("id, kind, title, detail, status, outcome, created_at").order("created_at", { ascending: false }).limit(20),
    supabase.from("staff_letters").select("id, complaint_id, body, verdict, findings, reason, created_by, created_at").eq("status", "waiting").order("created_at"),
    supabase.from("agent_runs").select("id, question, answer, made_by, model, steps, problems, created_at").order("created_at", { ascending: false }).limit(5),
  ]);
  const ref = new Map(office.cases.map((c) => [c.id, c.reference]));
  const name = new Map(office.staff.map((s) => [s.id, s.name]));
  return (
    <>
      <PageHeader title="Assistant" subtitle="Ask about the caseload in plain words. It looks things up and prepares plans; nothing changes until you approve it." />
      {!office.ready && <p className="mb-4 rounded-lg bg-warn-soft p-3 text-sm ring-1 ring-warn/30">The assistant&apos;s tables are not in the database yet. Apply migration 0015_staff_tools.sql in Supabase.</p>}
      <Assistant
        briefing={describe(today)}
        proposals={(proposals ?? []) as unknown as ProposalRow[]}
        letters={((letters ?? []) as unknown as Omit<LetterWaiting, "reference" | "officer">[]).map((l) => ({ ...l, reference: ref.get(l.complaint_id) ?? "", officer: name.get(l.created_by ?? "") ?? "An officer" }))}
        runs={(runs ?? []) as unknown as RunRow[]}
        rules={office.rules.map((r) => ({ id: r.id, readback: r.readback, applies: office.cases.filter((c) => c.open && c.rules.includes(r.readback)).length }))}
        references={office.cases.map((c) => ({ id: c.id, reference: c.reference }))}
        example={{ officer: office.staff.find((s) => s.role === "officer")?.name.replace(/^Officer /, "").split(" ")[0] ?? "Achieng", toClose: office.cases.find((c) => c.status === "resolved" || c.status === "referred")?.reference ?? null }}
      />
    </>
  );
}
