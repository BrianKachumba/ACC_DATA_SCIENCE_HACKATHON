"use client";
// The person's initials. Opens a small menu: other pages, light or dark, log out.
// Built on <details>, so it opens without JavaScript too.
import { useEffect, useRef } from "react";
import Link from "next/link";
import clsx from "clsx";
import ThemeToggle from "./ThemeToggle";

type Words = { menu: string; logout: string; light: string; dark: string };

export default function AccountMenu({ name, role, dark, onBlack, links = [], words }: { name: string | null; role?: string; dark: boolean; onBlack?: boolean; links?: { href: string; label: string }[]; words: Words }) {
  const ref = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const close = (e: Event) => {
      const el = ref.current;
      if (!el?.open) return;
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !el.contains(e.target as Node)) el.open = false;
    };
    document.addEventListener("click", close);
    document.addEventListener("keydown", close);
    return () => {
      document.removeEventListener("click", close);
      document.removeEventListener("keydown", close);
    };
  }, []);
  const people = (name ?? "")
    .replace(/^(?:Officer|Supervisor)\s+/, "")
    .split(/\s+/)
    .filter(Boolean);
  const initials =
    [people[0], people.length > 1 ? people.at(-1) : ""]
      .map((w) => w?.[0] ?? "")
      .join("")
      .toUpperCase() || "?";
  return (
    <details ref={ref} className={clsx("relative shrink-0", onBlack && "ml-auto sm:ml-0")}>
      <summary aria-label={`${words.menu}${name ? `: ${name}` : ""}`} className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg px-1 text-sm [&::-webkit-details-marker]:hidden">
        <span className={clsx("grid h-9 w-9 place-items-center rounded-full text-xs font-bold", onBlack ? "bg-white text-flag-black" : "bg-brand-soft text-brand")}>{initials}</span>
        {role && <span>{role}</span>}
      </summary>
      <div className="absolute right-0 z-40 mt-1 w-60 overflow-hidden rounded-xl bg-card py-1 text-ink shadow-lg ring-1 ring-line">
        {name && <p className="border-b border-line px-4 py-2.5 text-sm font-medium">{name}</p>}
        {links.map((l) => (
          <Link key={l.href} href={l.href} onClick={() => ref.current && (ref.current.open = false)} className="flex min-h-11 items-center px-4 text-sm hover:bg-paper">
            {l.label}
          </Link>
        ))}
        <ThemeToggle dark={dark} row words={words} />
        <form action="/auth/signout" method="post">
          <button className="flex min-h-11 w-full items-center gap-2.5 px-4 text-left text-sm hover:bg-paper">
            {words.logout}
          </button>
        </form>
      </div>
    </details>
  );
}
