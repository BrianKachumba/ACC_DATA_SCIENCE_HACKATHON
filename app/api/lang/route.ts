// POST {lang}: set the interface language cookie; for logged-in users also save it to the profile
// (which makes AI summaries and answers use the same language).
import { NextResponse } from "next/server";
import { z } from "zod";
import { handleError, parseBody } from "@/lib/api";
import { getSession } from "@/lib/auth/roles";
import { LANG_COOKIE } from "@/lib/i18n";

export async function POST(req: Request) {
  try {
    const { lang } = await parseBody(req, z.object({ lang: z.enum(["en", "sw"]) }));
    const { supabase, user } = await getSession();
    if (user) await supabase.from("profiles").update({ preferred_language: lang }).eq("id", user.id);
    const res = NextResponse.json({ ok: true });
    res.cookies.set(LANG_COOKIE, lang, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
    return res;
  } catch (e) {
    return handleError(e);
  }
}
