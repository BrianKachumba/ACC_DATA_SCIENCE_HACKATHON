"use client";
// The waiting logo. While a page opens or something is being sent, the HakiLens shield appears in the
// middle of the screen: the flag's colours run around its edge, and the lens slides along the beam of
// the H as it tips and settles like a balance. People who ask their device for less motion get a
// slow, still fade instead (app/globals.css).
import { Suspense, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import clsx from "clsx";
import { begin, current, opensPage, subscribe, type Wait } from "@/lib/waiting";
import { SHIELD } from "./Logo";
import { useT } from "./LangProvider";

/** The moving mark by itself. Size it with className (keep it at least 40px tall). */
export function MovingLogo({ className }: { className?: string }) {
  return (
    <svg viewBox="-5 -5 50 56" className={clsx("moving-logo shrink-0", className)} aria-hidden="true">
      <path d={SHIELD} fill="var(--color-brand)" />
      <g fill="none" strokeWidth="2.4" strokeLinecap="round" transform="translate(20 23) scale(1.13) translate(-20 -23)">
        <path d={SHIELD} pathLength="120" className="ml-run stroke-ink" />
        <path d={SHIELD} pathLength="120" className="ml-run ml-2 stroke-flag-red" />
        <path d={SHIELD} pathLength="120" className="ml-run ml-3 stroke-flag-green" />
      </g>
      <path d="M12.8 13.5V32.5M27.2 13.5V32.5" stroke="var(--color-card)" strokeWidth="3" strokeLinecap="round" />
      <g className="ml-beam">
        <path d="M12.8 23H27.2" stroke="var(--color-card)" strokeWidth="3" strokeLinecap="round" />
        <circle cx="20" cy="23" r="4.2" fill="var(--color-brand)" stroke="var(--color-card)" strokeWidth="2.4" className="ml-lens" />
      </g>
    </svg>
  );
}

/** For buttons and single lines: the shield turning on its axis, in the text's colour. */
export function TurningMark({ className }: { className?: string }) {
  return (
    <svg viewBox="0 0 40 46" className={clsx("turning-mark h-[1.15em] w-[1em] shrink-0", className)} aria-hidden="true">
      <path d={SHIELD} fill="none" stroke="currentColor" strokeWidth="4" strokeLinejoin="round" />
      <circle cx="20" cy="23" r="6" fill="currentColor" />
    </svg>
  );
}

/** Where the wait happens inside a card: the moving logo and what is being done. */
export function Working({ label }: { label: string }) {
  return (
    <div role="status" className="flex items-center gap-4 text-sm font-medium">
      <MovingLogo className="h-16 w-auto" /> {label}
    </div>
  );
}

/** The logo on its tile in the middle of the screen. Never blocks the page underneath. */
export function WaitingTile({ label, veil = false, late = false }: { label: string; veil?: boolean; /** Only after a moment, by CSS alone. */ late?: boolean }) {
  return (
    <div role="status" className={clsx("waiting-tile no-print pointer-events-none fixed inset-0 z-[29] grid place-items-center", veil && "bg-paper/60", late && "waiting-late")}>
      <span className="flex min-w-36 flex-col items-center gap-2 rounded-2xl bg-card px-6 pb-4 pt-5 text-center shadow-xl ring-1 ring-line">
        <MovingLogo className="h-20 w-auto" />
        <span className="max-w-56 text-sm font-medium text-ink">{label}</span>
      </span>
    </div>
  );
}

/** Put on a page's loading screen. Keeps the logo that the click started, so it does not blink. */
export function PageWait() {
  const t = useT();
  const [ready, setReady] = useState(false);
  useEffect(() => {
    setReady(true);
    return begin({ kind: "page" });
  }, []);
  // Before the scripts have loaded (a first visit on a slow phone) the server's copy shows by itself.
  return ready ? null : <WaitingTile label={t("wait.page")} late />;
}

const APPEAR_AFTER = { page: 120, work: 300 }; // quick answers never flash a logo
const STAY_AT_LEAST = 450;
const GIVE_UP_AFTER = 20_000; // a click that turned out not to open a page

/** Mounted once in the layout: watches links, forms and lib/waiting.ts. */
export default function Waiting() {
  return (
    <Suspense>
      <Watcher />
    </Suspense>
  );
}

function Watcher() {
  const t = useT();
  const wait = useSyncExternalStore(subscribe, current, () => null);
  const [shown, setShown] = useState<Wait | null>(null);
  const since = useRef(0);

  useEffect(() => {
    if (wait) {
      if (shown) {
        setShown(wait);
        return;
      }
      const id = setTimeout(() => {
        since.current = Date.now();
        setShown(wait);
      }, APPEAR_AFTER[wait.kind]);
      return () => clearTimeout(id);
    }
    if (!shown) return;
    // A short stay, so it does not blink; it also bridges the gap between "sent" and "page refreshed".
    const id = setTimeout(() => setShown(null), Math.max(80, STAY_AT_LEAST - (Date.now() - since.current)));
    return () => clearTimeout(id);
  }, [wait, shown]);

  // Links and ordinary forms: start on the click, stop when the address changes.
  const page = useRef<(() => void) | null>(null);
  const path = usePathname();
  const search = useSearchParams().toString();
  useEffect(() => {
    page.current?.();
    page.current = null;
  }, [path, search]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout>;
    const stop = () => {
      clearTimeout(timer);
      page.current?.();
      page.current = null;
    };
    const start = () => {
      stop();
      page.current = begin({ kind: "page" });
      timer = setTimeout(stop, GIVE_UP_AFTER);
    };
    const onClick = (e: MouseEvent) => {
      const a = (e.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (a && opensPage({ href: a.href, target: a.target, download: a.getAttribute("download") }, e, location.href)) start();
    };
    // A form React handles itself is cancelled by its own handler; only a real submit opens a page.
    const onSubmit = (e: SubmitEvent) => setTimeout(() => !e.defaultPrevented && start());
    document.addEventListener("click", onClick, true);
    document.addEventListener("submit", onSubmit, true);
    window.addEventListener("pageshow", stop); // back button, page kept in memory
    return () => {
      document.removeEventListener("click", onClick, true);
      document.removeEventListener("submit", onSubmit, true);
      window.removeEventListener("pageshow", stop);
      clearTimeout(timer);
    };
  }, []);

  if (!shown) return null;
  return <WaitingTile label={shown.label ?? t(shown.kind === "page" ? "wait.page" : "wait.work")} veil={shown.kind === "page"} />;
}
