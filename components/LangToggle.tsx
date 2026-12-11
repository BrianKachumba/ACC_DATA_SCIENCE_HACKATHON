"use client";
// EN | SW switch. Saves a cookie and, for logged-in users, their preferred language,
// so AI answers switch language too.
import { useRouter } from "next/navigation";
import { useState } from "react";
import clsx from "clsx";
import type { Lang } from "@/lib/i18n";

export default function LangToggle({ lang }: { lang: Lang }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function set(l: Lang) {
    if (l === lang || busy) return;
    setBusy(true);
    await fetch("/api/lang", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ lang: l }) });
    setBusy(false);
    router.refresh();
  }
  return (
    <div className="flex overflow-hidden rounded-md text-xs ring-1 ring-line" role="group" aria-label="Language / Lugha">
      {(["en", "sw"] as const).map((l) => (
        <button
          key={l}
          onClick={() => set(l)}
          aria-pressed={lang === l}
          className={clsx("px-2 py-1 font-medium", lang === l ? "bg-brand text-on-brand" : "bg-card text-muted hover:text-ink")}
          title={l === "en" ? "English" : "Kiswahili"}
        >
          {l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
