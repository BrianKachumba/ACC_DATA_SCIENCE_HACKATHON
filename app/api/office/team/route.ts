// The supervisor keeps what each officer can take on: languages, experience, case limit, leave and
// conflicts of interest. The planner uses nothing else about a person.
import { NextResponse } from "next/server";
import { z } from "zod";
import { ApiError, handleError, parseBody, requireApiRole, writeAudit } from "@/lib/api";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { normaliseLsk } from "@/lib/lsk";

const D = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("profile"), staff_id: z.string().uuid(), languages: z.array(z.enum(["en", "sw"])).min(1), categories: z.array(z.enum(COMPLAINT_CATEGORIES)).max(10), max_open: z.number().int().min(0).max(200), senior: z.boolean() }),
  z.object({ action: z.literal("add_leave"), staff_id: z.string().uuid(), from: D, to: D }),
  z.object({ action: z.literal("remove_leave"), id: z.string().uuid() }),
  z.object({ action: z.literal("add_conflict"), staff_id: z.string().uuid(), lsk: z.string().trim().min(3).max(40) }),
  z.object({ action: z.literal("remove_conflict"), id: z.string().uuid() }),
]);

export async function POST(req: Request) {
  try {
    const { supabase, user, profile } = await requireApiRole(["officer", "supervisor"]);
    const b = await parseBody(req, Body);
    // An officer may only declare their own conflict of interest; the rest is the supervisor's.
    if (profile.role !== "supervisor" && !(b.action === "add_conflict" && b.staff_id === user.id)) throw new ApiError(403, "Only a supervisor can change this.");
    const run = async () => {
      switch (b.action) {
        case "profile":
          return supabase.from("staff_profiles").upsert({ staff_id: b.staff_id, languages: b.languages, categories: b.categories, max_open: b.max_open, senior: b.senior } as never);
        case "add_leave":
          if (b.to < b.from) throw new ApiError(400, "The last day is before the first day.");
          return supabase.from("staff_leave").insert({ staff_id: b.staff_id, from_date: b.from, to_date: b.to, created_by: user.id } as never);
        case "remove_leave":
          return supabase.from("staff_leave").delete().eq("id", b.id);
        case "add_conflict": {
          const lsk = normaliseLsk(b.lsk);
          if (!lsk) throw new ApiError(400, "Enter the advocate's LSK number, for example P.105/1234/15.");
          return supabase.from("staff_conflicts").insert({ staff_id: b.staff_id, lsk_number: lsk, created_by: user.id } as never);
        }
        case "remove_conflict":
          return supabase.from("staff_conflicts").delete().eq("id", b.id);
      }
    };
    const { error } = await run();
    if (error?.code === "23505") throw new ApiError(409, "That is already on the list.");
    if (error) throw error;
    await writeAudit(req, user.id, `team_${b.action}`, "staff", "staff_id" in b ? b.staff_id : b.id);
    return NextResponse.json({ ok: true });
  } catch (e) {
    return handleError(e);
  }
}
