// What the app is waiting for right now. A page change, a send or a save each call begin() and call
// the function it returns when they are done; components/Waiting.tsx shows the moving logo meanwhile.
// Kept outside React so plain helpers (lib/fetcher.ts) can use it.
export type Wait = { kind: "page" | "work"; label?: string };

let waits: { id: number; wait: Wait }[] = [];
let nextId = 1;
const listeners = new Set<() => void>();
const changed = () => listeners.forEach((l) => l());

export function begin(wait: Wait): () => void {
  const id = nextId++;
  waits = [...waits, { id, wait }];
  changed();
  return () => {
    if (!waits.some((w) => w.id === id)) return;
    waits = waits.filter((w) => w.id !== id);
    changed();
  };
}

/** The newest thing being waited for, or null. A page change is shown before anything else. */
export function current(): Wait | null {
  return (waits.findLast((w) => w.wait.kind === "page") ?? waits.at(-1))?.wait ?? null;
}

export function subscribe(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}

type Click = { button: number; metaKey: boolean; ctrlKey: boolean; shiftKey: boolean; altKey: boolean };
type LinkLike = { href: string; target?: string; download?: string | null };

/** Does clicking this link take this tab to another page of the app? */
export function opensPage(link: LinkLike, click: Click, here: string): boolean {
  if (click.button !== 0 || click.metaKey || click.ctrlKey || click.shiftKey || click.altKey) return false;
  if ((link.target && link.target !== "_self") || link.download != null) return false;
  let to: URL;
  const from = new URL(here);
  try {
    to = new URL(link.href, here);
  } catch {
    return false;
  }
  if (to.origin !== from.origin || !/^https?:$/.test(to.protocol)) return false;
  // The same page, or another place on it: nothing to wait for.
  return to.pathname !== from.pathname || to.search !== from.search;
}
