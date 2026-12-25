// Wording and length rules for messages ACC staff send by SMS and email. Pure (no I/O) so it is
// unit-tested. Texts can be read on a locked phone, so SMS to the complainant carries only what the
// officer wrote, the reference number and where to reply.

/** GSM-7 basic characters; anything else forces the 70-character Unicode encoding. */
const GSM7 = /^[A-Za-z0-9 @£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;

export function smsSegments(text: string): { encoding: "GSM-7" | "Unicode"; chars: number; segments: number } {
  const unicode = !GSM7.test(text);
  const chars = [...text].length;
  const single = unicode ? 70 : 160;
  const multi = unicode ? 67 : 153;
  return { encoding: unicode ? "Unicode" : "GSM-7", chars, segments: chars <= single ? 1 : Math.ceil(chars / multi) };
}

/** Longest SMS we send: 3 segments. Longer messages are cut with "..." and point to the full text. */
export const SMS_MAX_CHARS = 459;

// "..." not "…": the single ellipsis character is not in the GSM-7 set and would switch the whole
// text to Unicode, cutting each SMS part from 153 to 67 characters.
function clip(text: string, max: number): string {
  const t = text.replace(/\s+/g, " ").trim();
  return [...t].length <= max ? t : [...t].slice(0, max - 3).join("").trimEnd() + "...";
}

export function complainantSms(body: string, reference: string, opts: { lang: "en" | "sw"; hasAccount: boolean; isRequest: boolean }): string {
  const head =
    opts.lang === "sw"
      ? opts.isRequest
        ? `HakiLens: ACC inaomba maelezo kuhusu malalamiko ${reference}: `
        : `HakiLens: Ujumbe wa ACC kuhusu malalamiko ${reference}: `
      : opts.isRequest
        ? `HakiLens: The ACC requests information on complaint ${reference}: `
        : `HakiLens: Message from the ACC on complaint ${reference}: `;
  const tail =
    opts.lang === "sw"
      ? opts.hasAccount
        ? " Jibu kwenye HakiLens."
        : ` Jibu kwa ACC ukitaja ${reference}.`
      : opts.hasAccount
        ? " Reply in HakiLens."
        : ` Reply to the ACC quoting ${reference}.`;
  return head + clip(body, SMS_MAX_CHARS - head.length - tail.length) + tail;
}

export function advocateSms(body: string, reference: string, replyUrl: string | null): string {
  const head = `Advocates Complaints Commission, complaint ${reference}: `;
  const tail = replyUrl ? ` Respond: ${replyUrl}` : " Details sent by email.";
  return head + clip(body, SMS_MAX_CHARS - head.length - tail.length) + tail;
}

export function advocateEmail(opts: { body: string; reference: string; advocateName: string | null; replyUrl: string | null; respondBy: string | null }): { subject: string; text: string } {
  const lines = [
    `Dear ${opts.advocateName?.trim() || "Advocate"},`,
    "",
    opts.body.trim(),
    "",
  ];
  if (opts.replyUrl) {
    lines.push(
      "You may read the complaint and send your response through this secure link:",
      opts.replyUrl,
      opts.respondBy ? `Please respond by ${opts.respondBy}.` : "",
      "",
    );
  }
  lines.push(
    `Please quote reference ${opts.reference} in any correspondence.`,
    "",
    "Advocates Complaints Commission",
    "This message was sent from the Commission's case management system (HakiLens).",
  );
  return { subject: `Complaint ${opts.reference}: message from the Advocates Complaints Commission`, text: lines.filter((l, i, a) => !(l === "" && a[i - 1] === "")).join("\n") };
}
