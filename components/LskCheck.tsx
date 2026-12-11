"use client";
// "Is my advocate active?" (Spec idea #6). The ACC and the Judiciary tell the public to check an
// advocate on the Law Society of Kenya search portal. HakiLens links there; it does not scrape it.
import { ShieldCheck } from "lucide-react";
import ACC from "@/config/acc.json";
import { useT } from "./LangProvider";

export default function LskCheck({ name, compact }: { name?: string | null; compact?: boolean }) {
  const t = useT();
  return (
    <div className="flex gap-3 rounded-lg border border-brand/20 bg-brand-soft/60 p-3 text-sm">
      <ShieldCheck className="mt-0.5 h-5 w-5 shrink-0 text-brand" aria-hidden />
      <div>
        <p className="font-medium">{t("lsk.question", { name: name ? `“${name}”` : t("lsk.yourAdvocate") })}</p>
        {!compact && (
          <p className="mt-0.5 text-muted">{t("lsk.body")}</p>
        )}
        <a href={ACC.lskAdvocateSearchUrl} target="_blank" rel="noreferrer" className="mt-1 inline-block font-medium text-brand underline">
          {t("lsk.link")}
        </a>
      </div>
    </div>
  );
}
