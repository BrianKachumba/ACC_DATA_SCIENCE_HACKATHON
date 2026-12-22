// Acknowledgement draft for a complaint registered by an officer. Written by code from a fixed
// template (no AI), so it is instant, free and never says more than it should. The officer
// copies it into their own reply; HakiLens sends nothing. Kiswahili wording should be checked
// by a native speaker before launch.
import type { IntakeChannel } from "./review";

export type AckInput = {
  name: string | null;
  advocateName: string | null;
  channel: IntakeChannel;
  receivedOn: string; // YYYY-MM-DD
  reference: string;
  dueDate: string | null; // YYYY-MM-DD
  officerName: string | null;
};

const fmt = (iso: string, locale: string) =>
  new Date(`${iso}T12:00:00+03:00`).toLocaleDateString(locale, { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });

export function acknowledgement(a: AckInput, lang: "en" | "sw"): string {
  if (lang === "sw") {
    const how = { email: "kwa barua pepe", letter: "kwa barua", walk_in: "ana kwa ana", phone: "kwa simu" }[a.channel];
    return [
      `Mpendwa ${a.name || "Mlalamikaji"},`,
      "",
      `Asante kwa malalamiko yako kuhusu ${a.advocateName ? `wakili ${a.advocateName}` : "wakili"}, ambayo Tume ya Malalamiko dhidi ya Mawakili (Advocates Complaints Commission) iliyapokea ${how} tarehe ${fmt(a.receivedOn, "sw-KE")}.`,
      `Nambari yako ya kumbukumbu ni ${a.reference}. Tafadhali itaje katika mawasiliano yoyote nasi.`,
      "",
      `Kinachofuata: afisa atakagua malalamiko yako na huenda akawasiliana nawe kupata maelezo au nyaraka zaidi.${a.dueDate ? ` Tunalenga kukujulisha hatua iliyofikiwa kufikia ${fmt(a.dueDate, "sw-KE")}.` : ""} Kupokelewa kwa malalamiko hakumaanishi kwamba Tume imefanya uamuzi wowote kuhusu wakili.`,
      "",
      "Wako mwaminifu,",
      a.officerName || "[Jina la afisa]",
      "Tume ya Malalamiko dhidi ya Mawakili",
    ].join("\n");
  }
  const how = { email: "by email", letter: "by letter", walk_in: "in person", phone: "by phone" }[a.channel];
  return [
    `Dear ${a.name || "Complainant"},`,
    "",
    `Thank you for your complaint about ${a.advocateName ? `advocate ${a.advocateName}` : "an advocate"}, which the Advocates Complaints Commission received ${how} on ${fmt(a.receivedOn, "en-KE")}.`,
    `Your reference number is ${a.reference}. Please quote it whenever you contact us.`,
    "",
    `What happens next: an officer will review your complaint and may contact you for more information or documents.${a.dueDate ? ` We aim to update you on progress by ${fmt(a.dueDate, "en-KE")}.` : ""} Receiving a complaint does not mean the Commission has made any finding about the advocate.`,
    "",
    "Yours faithfully,",
    a.officerName || "[Officer name]",
    "Advocates Complaints Commission",
  ].join("\n");
}
