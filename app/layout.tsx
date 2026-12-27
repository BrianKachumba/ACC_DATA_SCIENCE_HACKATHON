import type { Metadata, Viewport } from "next";
import Link from "next/link";
import localFont from "next/font/local";
import clsx from "clsx";
import "./globals.css";
import { getSession, homeFor } from "@/lib/auth/roles";
import { getT } from "@/lib/i18n-server";
import { LangProvider } from "@/components/LangProvider";
import LangToggle from "@/components/LangToggle";
import { ToastProvider } from "@/components/Toast";
import ThemeToggle from "@/components/ThemeToggle";
import { Logo } from "@/components/Logo";
import { FlagImage, FlagStripes } from "@/components/Flag";
import StaffNav from "@/components/StaffNav";
import AccountMenu from "@/components/AccountMenu";
import Waiting from "@/components/Waiting";
import { THEME_COOKIE } from "@/lib/theme";
import { cookies } from "next/headers";

// Served from our own site, so no visitor's address goes to a font company. Licences: app/fonts.
const inter = localFont({ src: "./fonts/inter-latin-wght-normal.woff2", weight: "100 900", variable: "--font-inter", display: "swap" });
const sourceSerif = localFont({ src: "./fonts/source-serif-4-latin-wght-normal.woff2", weight: "200 900", variable: "--font-source-serif", display: "swap" });

export const metadata: Metadata = {
  title: "HakiLens: a second pair of eyes on your case",
  description: "Understand your legal case, ask better questions, and keep a clear record. Legal information, not legal advice.",
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#14130f" };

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

  const words = { menu: t("nav.menu"), logout: t("nav.logout"), light: t("nav.light"), dark: t("nav.dark") };
  const onBlack = staff || role === "admin";
  const link = "rounded-md px-2 py-2.5 hover:bg-paper";

  return (
    <html lang={lang} className={clsx(inter.variable, sourceSerif.variable, dark && "dark")}>
      <body className="flex min-h-screen flex-col">
        <LangProvider lang={lang}>
          <a href="#main" className="sr-only z-50 rounded-lg bg-card px-4 py-2 focus:not-sr-only focus:fixed focus:left-4 focus:top-4">Skip to content</a>
          {onBlack ? (
            <header className="no-print sticky top-0 z-30 bg-flag-black text-white">
              <div className="mx-auto flex max-w-6xl flex-wrap items-center gap-x-6 px-4 max-sm:pt-1.5">
                <Link href={homeFor(role as never)}><Logo onBlack /></Link>
                <span className="hidden border-l border-white/30 pl-4 text-[13px] leading-tight text-white/80 md:block">
                  Advocates Complaints<br />Commission staff
                </span>
                {staff ? <StaffNav supervisor={role === "supervisor"} /> : <span className="sm:ml-auto" />}
                <AccountMenu name={name} role={role === "supervisor" ? "Supervisor" : role === "officer" ? "Officer" : "Admin"} dark={dark} onBlack words={words} />
              </div>
              <FlagStripes className="h-2.5" />
            </header>
          ) : (
            <>
              <div className="no-print bg-flag-black text-white">
                <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-2 text-xs sm:text-[13px]">
                  <FlagImage alt={t("strip.flag")} className="ring-1 ring-white" />
                  <span className="hidden md:inline">{t("strip.for")}</span>
                  <span className="text-white/85 md:ml-auto">{t("strip.demo")}</span>
                </div>
              </div>
              <header className="no-print sticky top-0 z-30 border-b border-line bg-card">
                <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-2.5 sm:gap-4">
                  <Link href={role ? homeFor(role as never) : "/"} className="mr-auto"><Logo /></Link>
                  <nav className="flex items-center gap-1 text-[15px] sm:gap-3">
                    {!role && (
                      <>
                        <Link className={`${link} hidden lg:block`} href="/#how">{t("nav.how")}</Link>
                        <Link className={`${link} hidden lg:block`} href="/research">{t("nav.science")}</Link>
                        <span className="hidden sm:block"><ThemeToggle dark={dark} words={words} /></span>
                      </>
                    )}
                    {role === "complainant" && <Link className={`${link} hidden whitespace-nowrap sm:block`} href="/cases">{t("nav.myCases")}</Link>}
                    <LangToggle lang={lang} />
                    {!role && (
                      <>
                        <Link className={`${link} whitespace-nowrap`} href="/login">{t("nav.login")}</Link>
                        <Link className="hidden min-h-11 items-center rounded-lg bg-brand px-4 font-semibold text-on-brand hover:bg-brand-dark sm:flex" href="/signup">{t("nav.start")}</Link>
                      </>
                    )}
                  </nav>
                  {role && <AccountMenu name={name} dark={dark} links={[{ href: "/cases", label: t("nav.myCases") }, { href: "/settings", label: t("nav.settings") }]} words={words} />}
                </div>
              </header>
            </>
          )}
          <main id="main" className="print-main mx-auto w-full max-w-6xl flex-1 px-4 py-6 sm:py-9">
            <ToastProvider>{children}</ToastProvider>
          </main>
          <Waiting />
          <footer className="no-print border-t border-line bg-card">
            {!onBlack && <FlagStripes className="h-2.5" />}
            <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-x-6 gap-y-2 px-4 py-4 text-[13px] text-muted">
              <p className="flex items-center gap-2.5">
                {onBlack && <FlagImage alt={t("strip.flag")} />}
                {onBlack ? t("strip.demo") : t("footer.notAdvice")}
              </p>
              <span className="flex flex-wrap gap-x-4 gap-y-1">
                <Link href="/research" className="underline">{t("footer.research")}</Link>
                <Link href="/evals" className="underline">{t("footer.evals")}</Link>
                <Link href="/break" className="underline">{t("footer.break")}</Link>
                <Link href="/verify" className="underline">{t("footer.verify")}</Link>
                <Link href="/privacy" className="underline">{t("footer.privacy")}</Link>
              </span>
            </div>
          </footer>
        </LangProvider>
      </body>
    </html>
  );
}
