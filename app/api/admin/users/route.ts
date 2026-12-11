// POST (admin only): set a user's role by email. Staff accounts are created this way
// (no public staff sign-up): the person signs up, then an admin promotes them.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { createAdminClient } from "@/lib/db/admin";

export async function POST(req: Request) {
  try {
    const { user } = await requireApiRole(["admin"]);
    const body = await parseBody(req, z.object({ email: z.string().email(), role: z.enum(["complainant", "officer", "supervisor", "admin"]) }));
    const admin = createAdminClient();
    const { data, error } = await admin.auth.admin.listUsers({ page: 1, perPage: 1000 });
    if (error) throw error;
    const target = data.users.find((u) => u.email?.toLowerCase() === body.email.toLowerCase());
    if (!target) throw new ApiError(404, "No account with that email. Ask them to sign up first.");
    const { error: e2 } = await admin.from("profiles").update({ role: body.role } as never).eq("id", target.id);
    if (e2) throw e2;
    await writeAudit(req, user.id, `role_set:${body.role}`, "profile", target.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
