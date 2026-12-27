// The HakiLens mark: a shield that is also an eye. Inside it, the H carries a lens on its crossbar,
// level like a balance. Drawn once here; the app icon (app/icon.svg) uses the same shapes.
import clsx from "clsx";

export const SHIELD = "M20 1C31 9 36 16 36 23C36 30 31 37 20 45C9 37 4 30 4 23C4 16 9 9 20 1Z";

/** `className` sets the size and the shield's colour (text-…); `ink` is the colour of the H. */
export function Mark({ className, ink = "var(--color-card)" }: { className?: string; ink?: string }) {
  return (
    <svg viewBox="0 0 40 46" className={clsx("shrink-0", className)} aria-hidden="true">
      <path d={SHIELD} fill="currentColor" />
      <path d="M12.8 13.5V32.5M27.2 13.5V32.5M12.8 23H27.2" stroke={ink} strokeWidth="3" strokeLinecap="round" fill="none" />
      <circle cx="20" cy="23" r="4.2" fill="currentColor" stroke={ink} strokeWidth="2.4" />
    </svg>
  );
}

/** Mark and name together, for headers. */
export function Logo({ onBlack = false }: { onBlack?: boolean }) {
  return (
    <span className="flex items-center gap-2.5">
      <Mark className={clsx("h-9 w-auto", onBlack ? "text-white" : "text-brand")} ink={onBlack ? "var(--color-flag-black)" : undefined} />
      <span className="font-serif text-xl font-bold tracking-tight">HakiLens</span>
    </span>
  );
}
