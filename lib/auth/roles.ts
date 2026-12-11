// Role helpers used by pages and route handlers. The database also enforces these rules
// through Row Level Security; these checks give friendly errors and redirects.
import "server-only";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/db/server";

export type Role = "complainant" | "officer" | "supervisor" | "admin";

export type Profile = {
  id: string;
  role: Role;
  full_name: string | null;
  phone: string | null;
  preferred_language: "en" | "sw";
  consent_version: string | null;
};

export async function getSession() {
  const supabase = await createClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return { supabase, user: null, profile: null };
  const { data: profile } = await supabase
    .from("profiles")
    .select("id, role, full_name, phone, preferred_language, consent_version")
    .eq("id", user.id)
    .single<Profile>();
  return { supabase, user, profile };
}

/** For pages: redirect to login (or the right home) when the role does not match. */
export async function requirePageRole(roles: Role[]) {
  const s = await getSession();
  if (!s.user || !s.profile) redirect("/login");
  if (!roles.includes(s.profile.role)) redirect(homeFor(s.profile.role));
  return s as { supabase: typeof s.supabase; user: NonNullable<typeof s.user>; profile: Profile };
}

export function homeFor(role: Role) {
  if (role === "officer" || role === "supervisor") return "/acc";
  if (role === "admin") return "/admin";
  return "/cases";
}

export const isStaff = (role?: Role | null) => role === "officer" || role === "supervisor";
