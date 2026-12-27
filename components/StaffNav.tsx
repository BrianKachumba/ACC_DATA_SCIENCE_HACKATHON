"use client";
// Staff pages in the black header, with a white line under the one that is open.
import Link from "next/link";
import { usePathname } from "next/navigation";
import clsx from "clsx";

export default function StaffNav({ supervisor }: { supervisor: boolean }) {
  const path = usePathname();
  const items = [
    { href: "/acc", label: "Queue", on: path === "/acc" || path.startsWith("/acc/complaints") || path.startsWith("/acc/intake") },
    ...(supervisor
      ? [
          { href: "/acc/analytics", label: "Analytics", on: path.startsWith("/acc/analytics") },
          { href: "/acc/assistant", label: "Assistant", on: path.startsWith("/acc/assistant") },
          { href: "/acc/team", label: "Team", on: path.startsWith("/acc/team") },
        ]
      : []),
  ];
  return (
    <nav aria-label="Staff pages" className="order-last -mx-1 flex w-full gap-5 sm:order-none sm:mx-0 sm:ml-auto sm:w-auto sm:gap-6">
      {items.map((x) => (
        <Link
          key={x.href}
          href={x.href}
          aria-current={x.on ? "page" : undefined}
          className={clsx("border-b-4 px-1 pb-2 pt-2 text-[15px] text-white sm:pb-4 sm:pt-5", x.on ? "border-white font-semibold" : "border-transparent hover:border-white/40")}
        >
          {x.label}
        </Link>
      ))}
    </nav>
  );
}
