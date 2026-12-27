// PATCH { decision }: the supervisor approves or rejects something the agent prepared.
// Approval is where a change really happens, so everything is checked again against the office as
// it is now. Writes to complaints use the supervisor's own rights, so the database's rules apply.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";
import { loadOffice } from "@/lib/office/load";
import { RULE_TEXT, checkPlan } from "@/lib/office/planner";
import { OfficeRule, readBack } from "@/lib/office/rules";
import type { Proposal } from "@/lib/office/tools";

const Body = z.object({ decision: z.enum(["approve", "reject"]) });

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["supervisor"]);
    const { decision } = await parseBody(req, Body);
    const db = createAdminClient();
    const now = new Date().toISOString();
    // Claim it first, so a double click or two supervisors cannot apply it twice.
    const { data: got } = await db.from("agent_proposals").update({ status: decision === "approve" ? "approved" : "rejected", decided_by: user.id, decided_at: now } as never).eq("id", id).eq("status", "waiting").select("*").maybeSingle();
    if (!got) throw new ApiError(409, "This was already decided.");
    const p = got as unknown as Proposal & { id: string };
    const finish = async (status: string, outcome: string) => {
      await db.from("agent_proposals").update({ status, outcome } as never).eq("id", id);
      await writeAudit(req, user.id, `agent_proposal_${status}`, "agent_proposal", id);
      return NextResponse.json({ status, outcome });
    };
    if (decision === "reject") return await finish("rejected", "Not applied.");

    try {
      if (p.kind === "rule") {
        const rule = OfficeRule.parse(p.payload.rule);
        const { error } = await supabase.from("office_rules").insert({ rule, readback: readBack(rule), source_text: null, created_by: user.id } as never);
        if (error) throw error;
        return await finish("approved", "The rule is on.");
      }

      if (p.kind === "send_back") {
        const { caseId, reference, reason } = p.payload;
        const { data: c } = await supabase.from("complaints").select("id, status").eq("id", caseId).single();
        if (!c || !["resolved", "referred"].includes(c.status)) return await finish("out_of_date", `${reference} is no longer resolved or referred, so nothing was changed.`);
        const { error } = await supabase.from("complaints").update({ status: "under_review" }).eq("id", caseId);
        if (error) throw error;
        await supabase.from("complaint_events").insert([
          { complaint_id: caseId, actor_id: user.id, event_type: "status_change", payload_json: { from: c.status, to: "under_review", note: null, returned: true } },
          { complaint_id: caseId, actor_id: user.id, event_type: "note", payload_json: { text: `Sent back for more work: ${reason}` } },
        ]);
        return await finish("approved", `${reference} is back under review.`);
      }

      // Reassignment: has anything moved since the plan was made, and does it still break no rule?
      const { moves, away } = p.payload;
      const st = await loadOffice();
      const open = st.cases.filter((c) => c.open);
      const changed = moves.filter((m) => (open.find((c) => c.id === m.caseId) ?? { assigned: "gone" }).assigned !== m.from);
      if (changed.length) return await finish("out_of_date", `${changed.map((m) => m.reference).join(", ")} changed after this plan was made. Ask again for a new plan.`);
      const staff = away ? st.staff.map((s) => (s.id === away.staffId ? { ...s, away: [...s.away, { from: away.from, to: away.to }] } : s)) : st.staff;
      const broken = checkPlan(staff, open, new Set(moves.map((m) => m.caseId)), moves, st.today);
      if (broken.length) return await finish("out_of_date", `It would now break a rule: ${broken[0].name} ${RULE_TEXT[broken[0].rule]} (${broken[0].reference}). Ask again for a new plan.`);
      let done = 0;
      const failed: string[] = [];
      for (const m of moves) {
        const { error } = await supabase.from("complaints").update({ assigned_officer_id: m.to }).eq("id", m.caseId);
        if (error) {
          failed.push(m.reference);
          continue;
        }
        await supabase.from("complaint_events").insert({ complaint_id: m.caseId, actor_id: user.id, event_type: "assignment", payload_json: { from: m.from, to: m.to, via: "planner" } });
        done++;
      }
      if (away) {
        const { count } = await db.from("staff_leave").select("id", { count: "exact", head: true }).eq("staff_id", away.staffId).eq("from_date", away.from).eq("to_date", away.to);
        if (!count) await supabase.from("staff_leave").insert({ staff_id: away.staffId, from_date: away.from, to_date: away.to, created_by: user.id } as never);
      }
      return await finish("approved", `${done} case${done === 1 ? "" : "s"} moved${away ? " and the absence is on the calendar" : ""}.${failed.length ? ` Not moved: ${failed.join(", ")}.` : ""}`);
    } catch (e) {
      // Nothing, or only part of it, was applied: let the supervisor try again.
      await db.from("agent_proposals").update({ status: "waiting", decided_by: null, decided_at: null } as never).eq("id", id);
      throw e;
    }
  } catch (e) {
    return handleError(e);
  }
}
export const maxDuration = 30;
