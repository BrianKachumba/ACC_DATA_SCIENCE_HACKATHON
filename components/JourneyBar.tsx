"use client";
// "You are here": the case journey S1-S5 as a path, with S6 (a dispute with the advocate)
// shown apart, because it can happen at any point rather than after judgment.
import clsx from "clsx";
import { Check, AlertTriangle } from "lucide-react";
import { STAGES, type StageCode } from "@/lib/config/stages";
import { useT } from "./LangProvider";
import type { MessageKey } from "@/lib/i18n";

const PATH = STAGES.filter((s) => s !== "S6");

export function JourneyBar({ stage }: { stage: StageCode }) {
  const t = useT();
  const idx = PATH.indexOf(stage as (typeof PATH)[number]);
  const dispute = stage === "S6";
  const name = (s: StageCode) => t(`stage.${s}.name` as MessageKey);

  return (
    <nav aria-label={t("journey.label")} className="no-print">
      {/* Phones: one line with the current stage and a segmented bar. */}
      <div className="sm:hidden">
        <p className="text-xs text-muted">
          {dispute ? t("journey.dispute") : t("journey.stepOf", { n: String(idx + 1), total: String(PATH.length) })}
          <span className="font-medium text-ink"> · {name(stage)}</span>
        </p>
        {!dispute && (
          <div className="mt-1.5 flex gap-1" aria-hidden>
            {PATH.map((s, i) => (
              <span key={s} className={clsx("h-1.5 flex-1 rounded-full", i <= idx ? "bg-brand" : "bg-line")} />
            ))}
          </div>
        )}
      </div>

      {/* Larger screens: the whole path. */}
      <ol className="hidden items-center gap-1 sm:flex">
        {PATH.map((s, i) => {
          const done = !dispute && i < idx;
          const current = !dispute && i === idx;
          return (
            <li key={s} className="flex min-w-0 flex-1 items-center gap-1" aria-current={current ? "step" : undefined}>
              <span
                className={clsx(
                  "grid h-6 w-6 shrink-0 place-items-center rounded-full text-xs font-semibold tabular",
                  done && "bg-brand text-on-brand",
                  current && "bg-brand text-on-brand ring-4 ring-brand/20",
                  !done && !current && "bg-card text-muted ring-1 ring-line",
                )}
              >
                {done ? <Check className="h-3.5 w-3.5" aria-hidden /> : i + 1}
              </span>
              <span className={clsx("truncate text-xs", current ? "font-semibold text-ink" : "text-muted")}>{name(s)}</span>
              {i < PATH.length - 1 && <span aria-hidden className={clsx("mx-1 h-px min-w-3 flex-1", done ? "bg-brand" : "bg-line")} />}
            </li>
          );
        })}
        <li className="ml-2 flex shrink-0 items-center border-l border-line pl-3" aria-current={dispute ? "step" : undefined}>
          <span
            className={clsx(
              "inline-flex items-center gap-1 rounded-full px-2.5 py-1 text-xs",
              dispute ? "bg-accent-soft font-semibold text-accent ring-1 ring-accent/40" : "text-muted",
            )}
          >
            <AlertTriangle className="h-3.5 w-3.5" aria-hidden />
            {name("S6")}
          </span>
        </li>
      </ol>
    </nav>
  );
}
