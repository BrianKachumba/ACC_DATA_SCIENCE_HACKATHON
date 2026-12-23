// Whether a reply link still works. No server imports, so client components can use it.
export type LinkState = "active" | "expired" | "revoked" | "answered";

export function linkState(l: { expires_at: string; revoked_at: string | null }, answered: boolean, now = new Date()): LinkState {
  if (answered) return "answered";
  if (l.revoked_at) return "revoked";
  if (new Date(l.expires_at).getTime() <= now.getTime()) return "expired";
  return "active";
}
