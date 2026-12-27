// DELETE: switch an office rule off. It stays on record.
import { NextResponse } from "next/server";
import { handleError, requireApiRole, writeAudit } from "@/lib/api";

export async function DELETE(req: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const { id } = await params;
    const { supabase, user } = await requireApiRole(["supervisor"]);
    const { error } = await supabase.from("office_rules").update({ active: false } as never).eq("id", id);
    if (error) throw error;
    await writeAudit(req, user.id, "office_rule_off", "office_rule", id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
