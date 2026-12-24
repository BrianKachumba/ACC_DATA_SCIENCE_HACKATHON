// The public address for links we hand to people outside the app, such as the advocate's reply link.
// NEXT_PUBLIC_SITE_URL wins, except when it still points at this computer (localhost) while the app
// runs somewhere else: then the address the request came in on is used, so a link never says localhost.
const LOOPBACK = /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i;

function isLoopback(url: string): boolean {
  try {
    return LOOPBACK.test(new URL(url).hostname);
  } catch {
    return false;
  }
}

export function publicBaseUrl(requestOrigin: string, configured = process.env.NEXT_PUBLIC_SITE_URL): string {
  const env = (configured ?? "").trim();
  const useEnv = env !== "" && (!isLoopback(env) || isLoopback(requestOrigin));
  return (useEnv ? env : requestOrigin).replace(/\/+$/, "");
}

/** The origin a page request came in on, from the proxy headers Vercel sets. */
export function originFromHeaders(h: { get(name: string): string | null }): string {
  const host = h.get("x-forwarded-host") ?? h.get("host") ?? "localhost:3000";
  const proto = h.get("x-forwarded-proto") ?? (LOOPBACK.test(host.split(":")[0]) ? "http" : "https");
  return `${proto.split(",")[0].trim()}://${host.split(",")[0].trim()}`;
}
