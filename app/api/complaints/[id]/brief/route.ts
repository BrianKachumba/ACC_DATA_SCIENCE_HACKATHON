// POST: write the case brief and save it. The AI writes from numbered facts; code drops every
// point the facts do not support. If the AI is unavailable the brief is built by rules.
import { NextResponse } from "next/server";
import { ApiError, handleError, writeAudit } from "@/lib/api";
import { callJSON, enforceRateLimit } from "@/lib/ai/client";
import { PIPELINE_I_BRIEF } from "@/lib/ai/prompts";
import { userData } from "@/lib/ai/safety";
import { createAdminClient } from "@/lib/db/admin";
import { openCase } from "@/lib/staff/access";
import { BriefOutput, checkBrief, ruleBrief, type BriefCheck } from "@/lib/staff/brief";
import { loadCaseFile } from "@/lib/staff/case-file";
import { AUTHOR_LABEL } from "@/lib/staff/ledger";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { user } = await openCase(id, { work: false });
    const c = await loadCaseFile(id);
    if (!c) throw new ApiError(404, "Complaint not found.");
    let out: BriefCheck = { brief: ruleBrief(c.ledger, c.missing), dropped: [] };
    let made_by: "ai" | "rules" = "rules";
    let model: string | null = null;
    try {
      await enforceRateLimit(user.id);
      // Officers' private notes stay out of what is sent to the AI.
      const facts = c.ledger.filter((f) => f.who !== "officer").map((f) => ({ id: f.id, from: AUTHOR_LABEL[f.who], date: f.date, text: f.text }));
      const r = await callJSON({ feature: "case_brief", userId: user.id, schema: BriefOutput, system: PIPELINE_I_BRIEF, user: userData("facts_on_file", facts) });
      const checked = checkBrief(r.data, c.ledger);
      if (checked.brief.summary.length) {
        out = checked;
        made_by = "ai";
        model = r.model;
      }
    } catch (e) {
      console.error("brief: using the rules", (e as Error).message);
    }
    const row = { complaint_id: id, facts_hash: c.factsHash, brief: out.brief, dropped: out.dropped, made_by, model, created_at: new Date().toISOString() };
    const { error } = await createAdminClient().from("case_briefs").upsert(row as never);
    if (error) console.error("brief not saved", error.message);
    await writeAudit(req, user.id, "brief_written", "complaint", id);
    return NextResponse.json({ brief: { ...row, ledger: c.ledger } });
  } catch (e) {
    return handleError(e);
  }
}
export const maxDuration = 60;
