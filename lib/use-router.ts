"use client";
// Next's router, plus the waiting logo: while push() or refresh() is still loading, the app says so.
// Use this instead of next/navigation's useRouter.
import { useEffect, useMemo, useState, useTransition } from "react";
import { useRouter as useNextRouter } from "next/navigation";
import { begin } from "@/lib/waiting";

export function useRouter() {
  const router = useNextRouter();
  const [pending, start] = useTransition();
  const [kind, setKind] = useState<"page" | "work">("page");
  useEffect(() => (pending ? begin({ kind }) : undefined), [pending, kind]);
  return useMemo(
    () => ({
      push: (href: string) => {
        setKind("page");
        start(() => router.push(href));
      },
      replace: (href: string) => {
        setKind("page");
        start(() => router.replace(href));
      },
      refresh: () => {
        setKind("work");
        start(() => router.refresh());
      },
    }),
    [router],
  );
}
