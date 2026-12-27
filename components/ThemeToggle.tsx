"use client";
// Light / dark switch in the header, shown on every account. Light is the default.
// The choice is kept in a cookie so the server renders the right theme on the next visit.
import { useState } from "react";
import { Moon, Sun } from "lucide-react";

import { THEME_COOKIE } from "@/lib/theme";

/** `row`: a full line with words, for a menu. Otherwise a small icon button. */
export default function ThemeToggle({ dark: initial, row, words }: { dark: boolean; row?: boolean; words?: { light: string; dark: string } }) {
  const [dark, setDark] = useState(initial);
  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `${THEME_COOKIE}=${next ? "dark" : "light"}; path=/; max-age=31536000; samesite=lax`;
  }
  const label = dark ? (words?.light ?? "Light theme") : (words?.dark ?? "Dark theme");
  const Icon = dark ? Sun : Moon;
  if (row)
    return (
      <button type="button" onClick={toggle} className="flex min-h-11 w-full items-center gap-2.5 px-4 text-left text-sm hover:bg-paper">
        {label}
      </button>
    );
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={dark}
      className="grid h-10 w-10 place-items-center rounded-lg text-muted ring-1 ring-line hover:bg-paper hover:text-ink"
    >
      <Icon className="h-4 w-4" aria-hidden />
    </button>
  );
}
