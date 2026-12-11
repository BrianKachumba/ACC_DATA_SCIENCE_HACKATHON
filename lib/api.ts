// Shared helpers for route handlers: auth + role checks, case ownership, friendly errors,
// audit logging. Every route starts with requireApiRole().
import "server-only";
import { NextResponse } from "next/server";
import { createHash } from "crypto";
import { z } from "zod";
import { getSession, type Role } from "@/lib/auth/roles";
import { createAdminClient } from "@/lib/db/admin";

export class ApiError extends Error {
  constructor(public status: number, message: string, public extra?: Record<string, unknown>) {
    super(message);
  }
}

export async function requireApiRole(roles: Role[]) {
  const s = await getSession();
  if (!s.user || !s.profile) throw new ApiError(401, "Please log in again.");
  if (!roles.includes(s.profile.role)) throw new ApiError(403, "You do not have access to this.");
  return s as {
    supabase: typeof s.supabase;
    user: NonNullable<typeof s.user>;
    profile: NonNullable<typeof s.profile>;
  };
}

/** Never trust an ID from the browser: load the case through RLS and confirm ownership. */
export async function loadOwnedCase(
  supabase: Awaited<ReturnType<typeof requireApiRole>>["supabase"],
  caseId: string,
  userId: string,
) {
  if (!z.string().uuid().safeParse(caseId).success) throw new ApiError(400, "Invalid case id.");
  const { data } = await supabase.from("cases").select("*").eq("id", caseId).single();
  if (!data || data.owner_id !== userId) throw new ApiError(404, "Case not found.");
  return data;
}

export async function parseBody<T extends z.ZodTypeAny>(req: Request, schema: T): Promise<z.infer<T>> {
  let json: unknown;
  try {
    json = await req.json();
  } catch {
    throw new ApiError(400, "The request could not be read.");
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(400, "Some fields are missing or invalid.", { issues: parsed.error.issues });
  }
  return parsed.data;
}

export function handleError(err: unknown) {
  if (err instanceof ApiError) {
    return NextResponse.json({ error: err.message, ...err.extra }, { status: err.status });
  }
  console.error(err);
  return NextResponse.json({ error: "Something went wrong. Please try again." }, { status: 500 });
}

export async function writeAudit(
  req: Request,
  actorId: string,
  action: string,
  objectType: string,
  objectId: string | null,
) {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "unknown";
  const ip_hash = createHash("sha256").update(ip + (process.env.AUDIT_SALT ?? "hakilens")).digest("hex").slice(0, 32);
  await createAdminClient()
    .from("audit_log")
    .insert({ actor_id: actorId, action, object_type: objectType, object_id: objectId, ip_hash } as never);
}
