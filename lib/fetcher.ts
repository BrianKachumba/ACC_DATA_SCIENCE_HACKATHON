// Tiny client-side helper: JSON fetch with friendly error messages from our API.
import { begin } from "@/lib/waiting";

type Options = RequestInit & {
  json?: unknown;
  /** Words under the waiting logo. `false` when the screen already shows its own progress, or for quiet work such as autosave. */
  wait?: string | false;
};

export async function api<T = unknown>(url: string, { json, wait, ...init }: Options = {}): Promise<T> {
  const done = wait === false ? null : begin({ kind: "work", label: wait });
  try {
    const res = await fetch(url, {
      ...init,
      headers: json !== undefined ? { "Content-Type": "application/json", ...(init.headers ?? {}) } : init.headers,
      body: json !== undefined ? JSON.stringify(json) : init.body,
    });
    let data: unknown = null;
    try {
      data = await res.json();
    } catch {
      /* empty body */
    }
    if (!res.ok) {
      const msg = (data as { error?: string } | null)?.error ?? "Something went wrong. Please try again.";
      throw new Error(msg);
    }
    return data as T;
  } finally {
    done?.();
  }
}
