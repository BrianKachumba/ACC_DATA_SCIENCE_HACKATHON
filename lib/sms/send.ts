// Sends a text through Africa's Talking. With AT_USERNAME=sandbox (the default) messages go to
// the free sandbox and appear in its phone simulator only; no real text is sent and nothing is
// charged. Off unless AT_API_KEY is set. SERVER ONLY.
import "server-only";

export function smsEnabled(): boolean {
  return !!process.env.AT_API_KEY;
}

export async function sendSms(to: string, message: string): Promise<{ ok: boolean; status: string }> {
  const username = process.env.AT_USERNAME || "sandbox";
  const url =
    process.env.AT_SMS_URL ||
    (username === "sandbox" ? "https://api.sandbox.africastalking.com/version1/messaging" : "https://api.africastalking.com/version1/messaging");
  const form = new URLSearchParams({ username, to, message });
  if (process.env.AT_SENDER_ID) form.set("from", process.env.AT_SENDER_ID);
  try {
    const res = await fetch(url, {
      method: "POST",
      headers: { apiKey: process.env.AT_API_KEY!, Accept: "application/json", "Content-Type": "application/x-www-form-urlencoded" },
      body: form,
      signal: AbortSignal.timeout(10_000),
    });
    const json = (await res.json().catch(() => null)) as { SMSMessageData?: { Recipients?: { status?: string; statusCode?: number }[] } } | null;
    const r = json?.SMSMessageData?.Recipients?.[0];
    const ok = res.ok && !!r && (r.statusCode === 100 || r.statusCode === 101 || r.statusCode === 102);
    return { ok, status: r?.status ?? `HTTP ${res.status}` };
  } catch (e) {
    return { ok: false, status: (e as Error).name };
  }
}
