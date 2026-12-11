"use client";
// Light / dark switch in the header, shown on every account. Light is the default.
// The choice is kept in a cookie so the server renders the right theme on the next visit.
import { useState } from "react";
import { Moon, Sun } from "lucide-react";

import { THEME_COOKIE } from "@/lib/theme";

export default function ThemeToggle({ dark: initial }: { dark: boolean }) {
  const [dark, setDark] = useState(initial);
  function toggle() {
    const next = !dark;
    setDark(next);
    document.documentElement.classList.toggle("dark", next);
    document.cookie = `${THEME_COOKIE}=${next ? "dark" : "light"}; path=/; max-age=31536000; samesite=lax`;
  }
  const label = dark ? "Switch to light theme" : "Switch to dark theme";
  return (
    <button
      type="button"
      onClick={toggle}
      aria-label={label}
      title={label}
      aria-pressed={dark}
      className="grid h-8 w-8 place-items-center rounded-md text-muted ring-1 ring-line hover:bg-paper hover:text-ink"
    >
      {dark ? <Sun className="h-4 w-4" aria-hidden /> : <Moon className="h-4 w-4" aria-hidden />}
    </button>
  );
}
