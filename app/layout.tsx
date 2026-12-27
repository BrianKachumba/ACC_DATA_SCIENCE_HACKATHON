import type { Metadata, Viewport } from "next";
import Link from "next/link";
import "./globals.css";
import { getSession, homeFor } from "@/lib/auth/roles";
import { getT } from "@/lib/i18n-server";
import { LangProvider } from "@/components/LangProvider";
import LangToggle from "@/components/LangToggle";
import { ToastProvider } from "@/components/Toast";
import ThemeToggle from "@/components/ThemeToggle";
import { THEME_COOKIE } from "@/lib/theme";
import { cookies } from "next/headers";

export const metadata: Metadata = {
  title: "HakiLens: a second pair of eyes on your case",
  description: "Understand your legal case, ask better questions, and keep a clear record. Legal information, not legal advice.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#ffffff" };

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  let role: string | null = null;
  let name: string | null = null;
  let profileLang: string | null = null;
  try {
    const s = await getSession();
    role = s.profile?.role ?? null;
    name = s.profile?.full_name ?? null;
    profileLang = s.profile?.preferred_language ?? null;
  } catch {
    /* env not configured yet: render public layout */
  }
  const staff = role === "officer" || role === "supervisor";
  const { lang, t } = await getT(profileLang);
  // Light by default; dark only if the person chose it with the header button.
  const dark = (await cookies()).get(THEME_COOKIE)?.value === "dark";

  return (
    <html lang={lang} className={dark ? "dark" : undefined}>
      <body className="flex min-h-screen flex-col">
        <a href="#main" className="sr-only z-50 rounded-lg bg-card px-4 py-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
        <header className="no-print sticky top-0 z-30 border-b border-line/80 bg-card/90 backdrop-blur">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-4 gap-y-1 px-4 py-3">
            <Link href={role ? homeFor(role as never) : "/"} className="flex items-center gap-2">
              <span className="grid h-8 w-8 place-items-center rounded-lg bg-brand font-serif text-lg font-bold text-on-brand">H</span>
              <span className="font-serif text-lg font-semibold">
                HakiLens{staff && <span className="ml-1 text-sm font-normal text-muted">ACC</span>}
              </span>
            </Link>
            <nav className={`flex items-center text-sm sm:gap-3 ${role === "supervisor" ? "" : "gap-1"} ${role === "supervisor" ? "-mx-2 flex-wrap sm:mx-0" : ""}`}>
              <ThemeToggle dark={dark} />
              {!staff && role !== "admin" && <LangToggle lang={lang} />}
              {role === "complainant" && (
                <>
                  <Link className="rounded-md px-2.5 py-2 hover:bg-paper" href="/cases">{t("nav.myCases")}</Link>
                  <Link className="rounded-md px-2.5 py-2 hover:bg-paper" href="/settings">{t("nav.settings")}</Link>
                </>
              )}
              {staff && (
                <>
                  <Link className="rounded-md px-2 sm:px-2.5 py-2 hover:bg-paper" href="/acc">Queue</Link>
                  {role === "supervisor" && <Link className="rounded-md px-2 sm:px-2.5 py-2 hover:bg-paper" href="/acc/analytics">Analytics</Link>}
                  {role === "supervisor" && <Link className="rounded-md px-2 sm:px-2.5 py-2 hover:bg-paper" href="/acc/assistant">Assistant</Link>}
                  {role === "supervisor" && <Link className="rounded-md px-2 sm:px-2.5 py-2 hover:bg-paper" href="/acc/team">Team</Link>}
                </>
              )}
              {role === "admin" && <Link className="rounded-md px-2.5 py-2 hover:bg-paper" href="/admin">Admin</Link>}
              {role ? (
                <form action="/auth/signout" method="post">
                  <button className="whitespace-nowrap rounded-md px-2 py-2 text-muted hover:bg-paper sm:px-2.5" title={name ?? undefined}>{t("nav.logout")}</button>
                </form>
              ) : (
                <>
                  <Link className="rounded-md px-2.5 py-2 hover:bg-paper" href="/login">{t("nav.login")}</Link>
                  <Link className="rounded-lg bg-brand px-3 py-1.5 font-medium text-on-brand hover:bg-brand-dark" href="/signup">{t("nav.start")}</Link>
                </>
              )}
            </nav>
          </div>
        </header>
        <main id="main" className="print-main mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-10">
          <LangProvider lang={lang}><ToastProvider>{children}</ToastProvider></LangProvider>
        </main>
        <footer className="no-print border-t border-line bg-card">
          <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted">
            <p>{t("footer.notAdvice")}</p>
            <span className="flex gap-4"><Link href="/research" className="underline">{t("footer.research")}</Link><Link href="/evals" className="underline">{t("footer.evals")}</Link><Link href="/break" className="underline">{t("footer.break")}</Link><Link href="/privacy" className="underline">{t("footer.privacy")}</Link></span>
          </div>
        </footer>
      </body>
    </html>
  );
}
