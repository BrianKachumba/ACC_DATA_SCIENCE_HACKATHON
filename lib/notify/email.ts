// Sends an email through Brevo's free plan (300 emails a day, no domain needed: you verify one
// sender address). Off unless BREVO_API_KEY and EMAIL_FROM are set. SERVER ONLY.
import "server-only";

export function emailEnabled(): boolean {
  return !!process.env.BREVO_API_KEY && !!process.env.EMAIL_FROM;
}

export async function sendEmail(to: string, subject: string, text: string): Promise<{ ok: boolean; status: string }> {
  if (!emailEnabled()) return { ok: false, status: "email not configured" };
  try {
    const res = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: { "api-key": process.env.BREVO_API_KEY!, "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify({
        sender: { email: process.env.EMAIL_FROM, name: process.env.EMAIL_FROM_NAME || "Advocates Complaints Commission (via HakiLens)" },
        to: [{ email: to }],
        subject,
        textContent: text,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    // Brevo says why in the body, for example a sender that is not verified or an address it blocks.
    if (!res.ok) console.error("email: Brevo said", (await res.text().catch(() => "")).slice(0, 300));
    return { ok: res.ok, status: res.ok ? "accepted" : `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, status: (e as Error).name };
  }
}

/** A plausible email address, or null. */
export function cleanEmail(raw: string | null | undefined): string | null {
  const e = (raw ?? "").trim().toLowerCase();
  return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(e) ? e : null;
}
