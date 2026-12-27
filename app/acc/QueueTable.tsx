"use client";
// Queue table: whole rows are clickable, the header stays visible while scrolling, late cases are
// the only red on the page, and on phones each row becomes a card. Staff can move with the
// keyboard (j / k or arrow keys, Enter to open, / to search, ? for help).
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "@/lib/use-router";
import clsx from "clsx";
import { Keyboard } from "lucide-react";
import { Person } from "@/components/ui";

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
  /** Days to the due date; negative when it has passed. */
  dueIn: number | null;
  overdue: boolean;
  /** The 30-day clock is paused while the ACC waits for the complainant. */
  paused?: boolean;
  channel: string;
};

const days = (n: number) => `${n} day${n === 1 ? "" : "s"}`;

function Due({ r }: { r: QueueRow }) {
  if (!r.due || r.dueIn === null) return <span className="text-muted">Not set</span>;
  if (r.overdue) return <span className="font-bold text-danger" title={r.due}>{days(-r.dueIn)} late</span>;
  if (r.paused) return <span className="text-muted" title={`Due ${r.due}. The clock is paused while the ACC waits for the complainant.`}>Paused</span>;
  if (r.dueIn < 0) return <span className="text-muted" title={r.due}>Finished</span>;
  return <span title={r.due}>{r.dueIn === 0 ? "Today" : `in ${days(r.dueIn)}`}</span>;
}
const Status = ({ children }: { children: string }) => <span className="whitespace-nowrap rounded-full bg-paper px-2.5 py-0.5 text-[13px] font-semibold ring-1 ring-line">{children}</span>;
const Suggested = () => <span className="ml-1.5 rounded bg-accent-soft px-1.5 text-[11px] font-semibold text-accent" title="Suggested by the AI; no officer has confirmed it yet">AI</span>;
const urgency = (u: QueueRow["urgency"]) => (u ? <span className={u === "high" ? "font-semibold" : ""}>{u[0].toUpperCase() + u.slice(1)}</span> : <span className="text-muted">Pending</span>);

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
    if (active >= 0) bodyRef.current?.children[active]?.scrollIntoView({ block: "nearest" });
  }, [active]);

  return (
    <div>
      {rows.length === 0 && <p className="rounded-xl bg-paper px-4 py-10 text-center text-muted">No complaints match these filters.</p>}

      {/* Phones: one card for each complaint. */}
      <ul className="-mx-4 divide-y divide-line border-y border-line md:hidden">
        {rows.map((r) => (
          <li key={r.id}>
            <Link href={`/acc/complaints/${r.id}`} className="block px-4 py-3.5 hover:bg-paper">
              <span className="flex items-baseline justify-between gap-3">
                <span className="font-semibold text-brand">{r.reference}</span>
                <span className="text-sm"><Due r={r} /></span>
              </span>
              <span className="mt-0.5 block">{r.category}{r.categoryIsAi && <Suggested />}</span>
              <span className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
                <Status>{r.status}</Status>
                <span>{urgency(r.urgency)}{r.urgency && " urgency"}</span>
                <span className="text-muted">{r.officer?.replace(/^Officer /, "") ?? "No officer yet"}</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>

      {rows.length > 0 && (
        <div className="hidden max-h-[75vh] overflow-auto rounded-xl ring-1 ring-line md:block">
          <table className="w-full min-w-[56rem] text-left text-[15px]">
            <thead className="sticky top-0 z-10 bg-paper text-[13px] text-muted shadow-[0_1px_0_var(--color-line)]">
              <tr>
                <th scope="col" className="px-4 py-2.5 font-semibold">Reference</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">What it is about</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">Came by</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">Urgency</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">Status</th>
                <th scope="col" className="px-3 py-2.5 font-semibold">Officer</th>
                <th scope="col" className="px-4 py-2.5 text-right font-semibold">Due</th>
              </tr>
            </thead>
            <tbody ref={bodyRef} className="bg-card">
              {rows.map((r, i) => {
                const href = `/acc/complaints/${r.id}`;
                return (
                  <tr
                    key={r.id}
                    onClick={() => router.push(href)}
                    aria-selected={i === active}
                    className={clsx("cursor-pointer border-t border-line transition-colors hover:bg-paper", i === active && "bg-brand-soft/60 outline outline-2 -outline-offset-2 outline-brand")}
                  >
                    <td className="whitespace-nowrap px-4 py-3">
                      {/* A real link keeps the row reachable by Tab and opens in a new tab with Ctrl/Cmd-click. */}
                      <Link href={href} onClick={(e) => e.stopPropagation()} className="font-semibold text-brand underline underline-offset-2">
                        {r.reference}
                      </Link>
                    </td>
                    <td className="px-3 py-3">
                      {r.category}
                      {r.categoryIsAi && <Suggested />}
                      {r.completeness !== null && <span className="block text-[13px] text-muted tabular">{r.completeness}% complete</span>}
                    </td>
                    <td className="whitespace-nowrap px-3 py-3">
                      {r.channel}
                      <span className="block text-[13px] text-muted">{r.submitted}</span>
                    </td>
                    <td className="px-3 py-3">{urgency(r.urgency)}</td>
                    <td className="px-3 py-3"><Status>{r.status}</Status></td>
                    <td className="px-3 py-3">{r.officer ? <Person name={r.officer} /> : <span className="text-muted">No officer yet</span>}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular"><Due r={r} /></td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
      <div className="mt-2 flex items-center justify-between text-xs text-muted">
        <span className="tabular">{rows.length} complaint{rows.length === 1 ? "" : "s"}</span>
        <button onClick={() => setHelp(!help)} className="hidden items-center gap-1 hover:text-ink md:inline-flex">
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
