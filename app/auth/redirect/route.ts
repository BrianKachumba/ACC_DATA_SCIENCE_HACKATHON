// Sends a logged-in user to the right home for their role.
import { NextResponse } from "next/server";
import { getSession, homeFor } from "@/lib/auth/roles";

export async function GET(request: Request) {
  const { profile } = await getSession();
  const target = profile ? homeFor(profile.role) : "/login";
  return NextResponse.redirect(new URL(target, request.url));
}
