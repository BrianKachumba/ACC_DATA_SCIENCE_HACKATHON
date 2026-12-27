"use client";
// Honest waiting: AI steps take 5-30 seconds, so instead of a bare spinner we show what is
// happening, step by step (Doherty threshold: give feedback for anything over ~400 ms).
import { useEffect, useState } from "react";
import clsx from "clsx";
import { Check } from "lucide-react";
import { MovingLogo, PageWait, TurningMark } from "./Waiting";

export function StagedProgress({ steps, every = 4000, className }: { steps: string[]; every?: number; className?: string }) {
  const [i, setI] = useState(0);
  useEffect(() => {
    const id = setInterval(() => setI((x) => Math.min(x + 1, steps.length - 1)), every);
    return () => clearInterval(id);
  }, [steps.length, every]);
  return (
    <div role="status" aria-live="polite" className={clsx("flex items-center gap-5 text-sm", className)}>
      <MovingLogo className="h-20 w-auto" />
      <div className="space-y-2">
        {steps.map((s, j) => (
          <div key={s} className={clsx("flex items-center gap-2 transition-opacity", j > i && "opacity-40")}>
            {j < i ? (
              <Check className="h-4 w-4 shrink-0 text-brand" aria-hidden />
            ) : j === i ? (
              <TurningMark className="h-4 w-4 text-brand" />
            ) : (
              <span className="h-4 w-4 shrink-0 rounded-full border-2 border-line" aria-hidden />
            )}
            <span className={clsx(j === i ? "text-ink" : "text-muted")}>{s}</span>
          </div>
        ))}
        <span className="sr-only">{steps[i]}</span>
      </div>
    </div>
  );
}

/** The waiting logo over the outline of the page that is coming. */
function Skeleton({ className }: { className?: string }) {
  return <div aria-hidden className={clsx("animate-pulse rounded-lg bg-line/70", className)} />;
}

export function PageSkeleton({ variant = "page" }: { variant?: "page" | "workspace" | "table" }) {
  return (
    <div className="space-y-6">
      <PageWait />
      <div className="space-y-2">
        <Skeleton className="h-3 w-32" />
        <Skeleton className="h-8 w-72" />
      </div>
      {variant === "workspace" && (
        <>
          <Skeleton className="h-10 w-full" />
          <div className="grid gap-6 lg:grid-cols-[320px_1fr]">
            <div className="space-y-3">
              {[0, 1, 2].map((i) => (
                <Skeleton key={i} className="h-20" />
              ))}
            </div>
            <Skeleton className="h-[26rem]" />
          </div>
        </>
      )}
      {variant === "table" && (
        <div className="space-y-2">
          <Skeleton className="h-10" />
          {[0, 1, 2, 3, 4, 5].map((i) => (
            <Skeleton key={i} className="h-12" />
          ))}
        </div>
      )}
      {variant === "page" && (
        <div className="space-y-3">
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
          <Skeleton className="h-28" />
        </div>
      )}
    </div>
  );
}
