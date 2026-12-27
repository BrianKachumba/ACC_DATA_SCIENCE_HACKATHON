// The five steps at the top of a complaint file.
import clsx from "clsx";
import { SHIELD } from "@/components/Logo";
import { effectiveDueDate, isPaused } from "@/lib/config/acc";
import { caseSteps, day, type StepCase, type StepEvent } from "@/lib/staff/case-steps";

export function CaseSteps({ c, events, links, replies, overdue }: { c: StepCase; events: StepEvent[]; links: { created_at: string }[]; replies: { submitted_at: string }[]; overdue: boolean }) {
  const steps = caseSteps(c, events, links, replies);
  const due = effectiveDueDate(c);
  const now = steps.findLastIndex((s) => s.done);
  return (
    <div className="pt-1">
      <ol className="flex gap-1.5 sm:gap-2">
        {steps.map((s, i) => (
          <li
            key={s.label}
            aria-current={i === now ? "step" : undefined}
            className={clsx("min-w-0 flex-1 border-t-[5px] pt-2 text-[13px] leading-snug sm:text-[15px]", s.done ? "border-brand" : "border-line")}
          >
            <span className={clsx("block", i === now ? "font-bold" : s.done ? "font-semibold" : "text-muted")}>{s.label}</span>
            <span className={clsx("text-[13px] sm:text-sm", i === 4 && !s.done && overdue ? "font-bold text-danger" : "text-muted")}>
              {s.at ?? (i === 4 && !s.done && due ? `${overdue ? "was due" : "due"} ${day(due)}` : s.done ? "" : "not yet")}
            </span>
          </li>
        ))}
      </ol>
      {(c.status === "info_requested" || isPaused(c) || (c.paused_days ?? 0) > 0) && (
        <p className="mt-2 text-sm text-muted">
          {c.status === "info_requested" && "Waiting for information from the complainant. "}
          {isPaused(c) && "The clock is paused and restarts when they reply. "}
          {(c.paused_days ?? 0) > 0 && `The due date has moved on ${c.paused_days} day${c.paused_days === 1 ? "" : "s"} for earlier waits.`}
        </p>
      )}
    </div>
  );
}

export function ShieldTick({ ok }: { ok: boolean }) {
  return (
    <svg viewBox="0 0 40 46" className="h-[18px] w-4 shrink-0" aria-hidden="true">
      <path d={SHIELD} fill="currentColor" />
      <path d={ok ? "M12 23L18 29L28 17" : "M14 16L26 30M26 16L14 30"} stroke="var(--color-card)" strokeWidth="4.5" fill="none" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
