"use client";
// Queue table: whole rows are clickable, the header stays visible while scrolling, numbers
// line up, urgency pills carry an icon as well as a colour, and staff can move with the
// keyboard (j / k or arrow keys, Enter to open, / to search, ? for help).
import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import clsx from "clsx";
import { AlertTriangle, ArrowDown, Clock, Keyboard, Minus } from "lucide-react";

export type QueueRow = {
  id: string;
  reference: string;
  category: string;
  categoryIsAi: boolean;
  submitted: string;
  urgency: "low" | "medium" | "high" | null;
  completeness: number | null;
  status: string;
  officer: string | null;
  due: string | null;
  overdue: boolean;
  /** The 30-day clock is paused while the ACC waits for the complainant. */
  paused?: boolean;
  channel: string;
};

const URGENCY = {
  high: { icon: AlertTriangle, cls: "bg-danger-soft text-danger", label: "High" },
  medium: { icon: Minus, cls: "bg-warn-soft text-warn", label: "Medium" },
  low: { icon: ArrowDown, cls: "bg-paper text-muted ring-1 ring-line", label: "Low" },
} as const;

export default function QueueTable({ rows }: { rows: QueueRow[] }) {
  const router = useRouter();
  const [active, setActive] = useState(-1);
  const [help, setHelp] = useState(false);
  const bodyRef = useRef<HTMLTableSectionElement>(null);

  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement;
      if (el.closest("input, textarea, select, [contenteditable=true]") || e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "/") {
        e.preventDefault();
        document.querySelector<HTMLInputElement>('input[name="q"]')?.focus();
      } else if (e.key === "?") {
        setHelp((h) => !h);
      } else if (e.key === "Escape") {
        setHelp(false);
      } else if ((e.key === "j" || e.key === "ArrowDown") && rows.length) {
        e.preventDefault();
        setActive((i) => Math.min(i + 1, rows.length - 1));
      } else if ((e.key === "k" || e.key === "ArrowUp") && rows.length) {
        e.preventDefault();
        setActive((i) => Math.max(i - 1, 0));
      } else if (e.key === "Enter" && active >= 0 && rows[active]) {
        router.push(`/acc/complaints/${rows[active].id}`);
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [rows, active, router]);

  useEffect(() => {
    bodyRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div>
      <div className="max-h-[70vh] overflow-auto rounded-xl ring-1 ring-line/80">
        <table className="w-full min-w-[880px] text-left text-sm">
          <thead className="sticky top-0 z-10 bg-card text-xs uppercase tracking-wide text-muted shadow-[0_1px_0_var(--color-line)]">
            <tr>
              <th scope="col" className="px-4 py-3 font-medium">Reference</th>
              <th scope="col" className="px-3 py-3 font-medium">Category</th>
              <th scope="col" className="px-3 py-3 font-medium">Received</th>
              <th scope="col" className="px-3 py-3 font-medium">Via</th>
              <th scope="col" className="px-3 py-3 font-medium">Urgency</th>
              <th scope="col" className="px-3 py-3 text-right font-medium">Complete</th>
              <th scope="col" className="px-3 py-3 font-medium">Status</th>
              <th scope="col" className="px-3 py-3 font-medium">Officer</th>
              <th scope="col" className="px-4 py-3 font-medium">Due</th>
            </tr>
          </thead>
          <tbody ref={bodyRef} className="bg-card">
            {rows.length === 0 && (
              <tr>
                <td colSpan={9} className="py-12 text-center text-muted">
                  No complaints match these filters.
                </td>
              </tr>
            )}
            {rows.map((r, i) => {
              const u = r.urgency ? URGENCY[r.urgency] : null;
              const href = `/acc/complaints/${r.id}`;
              return (
                <tr
                  key={r.id}
                  onClick={() => router.push(href)}
                  aria-selected={i === active}
                  className={clsx(
                    "cursor-pointer border-t border-line/60 transition-colors hover:bg-paper",
                    i === active && "bg-brand-soft/60 outline outline-2 -outline-offset-2 outline-brand",
                  )}
                >
                  <td className="whitespace-nowrap px-4 py-3 font-mono text-[13px]">
                    {/* A real link keeps the row reachable by Tab and opens in a new tab with Ctrl/Cmd-click. */}
                    <a href={href} onClick={(e) => e.stopPropagation()} className="font-medium text-brand hover:underline">
                      {r.reference}
                    </a>
                  </td>
                  <td className="px-3 py-3">
                    {r.category}
                    {r.categoryIsAi && <span className="ml-1 rounded bg-accent-soft px-1 text-[11px] text-accent">AI</span>}
                  </td>
                  <td className="whitespace-nowrap px-3 py-3 text-muted tabular">{r.submitted}</td>
                  <td className="whitespace-nowrap px-3 py-3 text-muted">{r.channel}</td>
                  <td className="px-3 py-3">
                    {u ? (
                      <span className={clsx("inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-medium", u.cls)}>
                        <u.icon className="h-3 w-3" aria-hidden /> {u.label}
                      </span>
                    ) : (
                      <span className="text-xs text-muted">Pending</span>
                    )}
                  </td>
                  <td className="px-3 py-3 text-right tabular">{r.completeness == null ? "—" : `${r.completeness}%`}</td>
                  <td className="whitespace-nowrap px-3 py-3">{r.status}</td>
                  <td className="px-3 py-3">{r.officer ?? <span className="text-muted">Unassigned</span>}</td>
                  <td className="whitespace-nowrap px-4 py-3 tabular">
                    {r.overdue ? (
                      <span className="inline-flex items-center gap-1 font-medium text-danger">
                        <Clock className="h-3.5 w-3.5" aria-hidden /> {r.due} · Overdue
                      </span>
                    ) : r.paused ? (
                      <span className="text-muted" title="The clock is paused while the ACC waits for the complainant">{r.due} · Paused</span>
                    ) : (
                      r.due ?? "—"
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span className="tabular">{rows.length} complaint{rows.length === 1 ? "" : "s"}</span>
        <button onClick={() => setHelp(!help)} className="inline-flex items-center gap-1 hover:text-ink">
          <Keyboard className="h-3.5 w-3.5" aria-hidden /> Keyboard shortcuts <kbd className="rounded bg-paper px-1 ring-1 ring-line">?</kbd>
        </button>
      </div>
      {help && (
        <div role="dialog" aria-label="Keyboard shortcuts" className="mt-2 rounded-xl bg-card p-4 text-sm ring-1 ring-line">
          <ul className="grid gap-2 sm:grid-cols-2">
            {[
              ["j  or  ↓", "Next complaint"],
              ["k  or  ↑", "Previous complaint"],
              ["Enter", "Open the selected complaint"],
              ["/", "Search by reference or name"],
              ["?", "Show or hide this help"],
            ].map(([k, d]) => (
              <li key={k} className="flex items-center gap-3">
                <kbd className="min-w-16 rounded bg-paper px-2 py-0.5 text-center font-mono text-xs ring-1 ring-line">{k}</kbd>
                {d}
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}
