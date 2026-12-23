// Text messages about a complaint's status. Short, and with no details of the complaint, because
// a text can be read on a locked phone. The Kiswahili wording needs a native speaker's review.
export type SmsStatus = "submitted" | "under_review" | "info_requested" | "resolved" | "referred" | "closed";
export const SMS_STATUSES: SmsStatus[] = ["submitted", "under_review", "info_requested", "resolved", "referred", "closed"];

type Lang = "en" | "sw";

const EN: Record<SmsStatus, (ref: string) => string> = {
  submitted: (r) => `The ACC has received your complaint ${r}. We will text you when its status changes.`,
  under_review: (r) => `An ACC officer is now reviewing your complaint ${r}.`,
  info_requested: (r) => `The ACC needs more information about your complaint ${r}.`,
  resolved: (r) => `The ACC has marked your complaint ${r} as resolved.`,
  referred: (r) => `The ACC has referred your complaint ${r} to another body.`,
  closed: (r) => `The ACC has closed your complaint ${r}.`,
};
const SW: Record<SmsStatus, (ref: string) => string> = {
  submitted: (r) => `ACC imepokea malalamiko yako ${r}. Tutakutumia ujumbe hali yake ikibadilika.`,
  under_review: (r) => `Afisa wa ACC sasa anakagua malalamiko yako ${r}.`,
  info_requested: (r) => `ACC inahitaji maelezo zaidi kuhusu malalamiko yako ${r}.`,
  resolved: (r) => `ACC imeandika kwamba malalamiko yako ${r} yametatuliwa.`,
  referred: (r) => `ACC imepeleka malalamiko yako ${r} kwa taasisi nyingine.`,
  closed: (r) => `ACC imefunga malalamiko yako ${r}.`,
};

/**
 * The text for one status change. Portal users are pointed to HakiLens; people whose complaint the
 * ACC registered from an email, letter or visit have no account, so they are pointed to the ACC.
 */
export function statusSms(status: SmsStatus, reference: string, opts: { lang: Lang; hasAccount: boolean }): string {
  const body = (opts.lang === "sw" ? SW : EN)[status](reference);
  const next =
    opts.lang === "sw"
      ? opts.hasAccount
        ? " Ingia kwenye HakiLens kuona maelezo."
        : ` Wasiliana na ACC ukitaja nambari ${reference}.`
      : opts.hasAccount
        ? " Log in to HakiLens for details."
        : ` Contact the ACC quoting ${reference}.`;
  const tail = status === "submitted" && !opts.hasAccount ? "" : next;
  return `HakiLens: ${body}${tail}`;
}

/** A Kenyan mobile number in the +254 form the SMS provider needs, or null. */
export function kenyanMobile(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = raw.replace(/[\s().-]/g, "");
  const m = d.match(/^(?:\+?254|0)?([17]\d{8})$/);
  return m ? `+254${m[1]}` : null;
}
