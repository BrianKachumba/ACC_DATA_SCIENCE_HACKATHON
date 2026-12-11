// Email verification link lands here: exchange the code for a session, then go home.
import { NextResponse } from "next/server";
import { createClient } from "@/lib/db/server";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  if (code) {
    const supabase = await createClient();
    const { error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error) return NextResponse.redirect(new URL("/auth/redirect", url.origin));
  }
  return NextResponse.redirect(new URL("/login?error=The+verification+link+is+invalid+or+expired", url.origin));
}
