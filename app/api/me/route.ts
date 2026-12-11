// DELETE: delete the user's account and unfiled data (Spec 13, Data Protection Act).
// Complaints already filed with the ACC are kept (with only the shared milestones) because
// they are now an official record; the user is told this before confirming.
import { NextResponse } from "next/server";
import { handleError, requireApiRole, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";

export async function DELETE(req: Request) {
  try {
    const { user } = await requireApiRole(["complainant"]);
    const admin = createAdminClient();

    const { data: filed } = await admin
      .from("complaints")
      .select("case_id, shared_milestone_ids")
      .eq("complainant_id", user.id)
      .neq("status", "draft");
    const filedRows = (filed ?? []) as { case_id: string; shared_milestone_ids: string[] }[];
    const filedCaseIds = new Set(filedRows.map((f) => f.case_id));
    const keepMilestones = new Set(filedRows.flatMap((f) => f.shared_milestone_ids));

    const { data: cases } = await admin.from("cases").select("id").eq("owner_id", user.id);
    for (const { id } of (cases ?? []) as { id: string }[]) {
      if (!filedCaseIds.has(id)) {
        await admin.from("cases").delete().eq("id", id); // cascades to all case data
        continue;
      }
      // Filed case: remove everything except the shared milestones and the complaint.
      const { data: ms } = await admin.from("milestones").select("id").eq("case_id", id);
      const drop = ((ms ?? []) as { id: string }[]).map((m) => m.id).filter((m) => !keepMilestones.has(m));
      if (drop.length) await admin.from("milestones").delete().in("id", drop);
      await Promise.all([
        admin.from("case_intake").delete().eq("case_id", id),
        admin.from("chat_messages").delete().eq("case_id", id),
        admin.from("analyses").delete().eq("case_id", id),
        admin.from("stage_form_answers").delete().eq("case_id", id),
        admin.from("complaints").delete().eq("case_id", id).eq("status", "draft"),
      ]);
      await admin.from("cases").update({ confirmed_summary_id: null } as never).eq("id", id);
      await admin.from("case_summaries").delete().eq("case_id", id);
    }

    await writeAudit(req, user.id, "account_deleted", "profile", user.id);

    if (filedCaseIds.size === 0) {
      await admin.auth.admin.deleteUser(user.id); // cascades to the profile
      return NextResponse.json({ deleted: true, retainedComplaints: 0 });
    }
    // Keep the account shell so the filed complaint stays linked; scrub personal fields.
    await admin.from("profiles").update({ phone: null } as never).eq("id", user.id);
    return NextResponse.json({ deleted: true, retainedComplaints: filedCaseIds.size });
  } catch (e) {
    return handleError(e);
  }
}
