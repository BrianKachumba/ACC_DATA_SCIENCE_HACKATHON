import "server-only";
import { cookies } from "next/headers";
import { LANG_COOKIE, isLang, makeT, type Lang } from "@/lib/i18n";

/** Cookie wins (the header toggle); otherwise the logged-in user's saved language; otherwise English. */
export async function getLang(profileLang?: string | null): Promise<Lang> {
  const c = (await cookies()).get(LANG_COOKIE)?.value;
  if (isLang(c)) return c;
  if (isLang(profileLang)) return profileLang;
  return "en";
}

export async function getT(profileLang?: string | null) {
  const lang = await getLang(profileLang);
  return { lang, t: makeT(lang) };
}
