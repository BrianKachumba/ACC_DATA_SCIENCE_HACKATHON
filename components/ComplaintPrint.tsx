// Printable complaint information pack (Print / Save as PDF). It is NOT the ACC's official form and
// does not imitate its branding (accLogo in config/acc.json stays null until the ACC allows its logo): it gathers every detail the complainant needs to complete the
// official form from www.acc.go.ke and to email it, with evidence, to acc@ag.go.ke.
import type { ComplaintPack } from "@/lib/ai/schemas";
import { ACC_CONFIG } from "@/lib/config/acc";
import { FlagStripes } from "./Flag";
import { Mark } from "./Logo";
import PrintButton from "./PrintButton";
import { intakeAttribution } from "@/lib/intake/review";

type Milestone = { id: string; occurred_on: string; kind: string; raw_text: string; advocate_advice_text: string | null };

export default function ComplaintPrint({
  pack,
  reference,
  status,
  submittedAt,
  sharedMilestones,
  audience,
  backHref,
  receiptHash = null,
}: {
  pack: ComplaintPack;
  reference: string | null;
  status: string;
  submittedAt: string | null;
  sharedMilestones: Milestone[];
  audience: "complainant" | "officer";
  backHref: string;
  receiptHash?: string | null;
}) {
  const draft = status === "draft";
  const today = new Date().toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" });
  const row = (label: string, value: string | null | undefined) => (
    <tr className="border-b border-line">
      <th className="w-48 py-1.5 pr-3 text-left align-top font-medium text-muted">{label}</th>
      <td className="py-1.5">{value || <span className="text-muted">Not provided</span>}</td>
    </tr>
  );

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3 text-sm">
        <a href={backHref} className="text-brand underline">
          ← Back
        </a>
        <span className="text-muted">Choose &quot;Save as PDF&quot; as the printer to get a file you can email.</span>
        <PrintButton />
      </div>

      <article className="print-doc rounded-xl border border-line bg-white p-8 text-[13px] leading-relaxed text-ink shadow-sm">
        <FlagStripes className="mb-5 h-2.5" />
        <header className="border-b-2 border-ink pb-3">
          <div className="mb-3 flex items-center gap-3">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {ACC_CONFIG.accLogo && <img src={ACC_CONFIG.accLogo} alt="Advocates Complaints Commission" className="h-14 w-auto" />}
            <Mark className="h-10 w-auto text-brand [print-color-adjust:exact]" />
            <p>
              <span className="block font-semibold">Complaint information pack</span>
              <span className="text-xs text-muted">Prepared with HakiLens</span>
            </p>
          </div>
          <h1 className="mt-1 font-serif text-2xl font-semibold">Complaint about the conduct of an advocate</h1>
          <p className="mt-1 text-xs text-muted">
            For the Advocates Complaints Commission (Advocates Act, Cap. 16, section 53).{" "}
            {reference ? (
              <>
                HakiLens reference <strong className="text-ink">{reference}</strong>
                {submittedAt && `, submitted ${new Date(submittedAt).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" })}`}.
              </>
            ) : null}{" "}
            Printed {today}.
          </p>
          {receiptHash && (
            <p className="mt-1 text-xs text-muted">
              Receipt fingerprint (SHA-256): <span className="break-all font-mono text-ink">{receiptHash}</span>. Check it at /verify: it shows whether the complaint held by the
              Commission is unchanged since filing.
            </p>
          )}
          {pack.assisted && (
            <p className="mt-1 text-xs">
              Prepared with the assistance of {pack.assisted.desk_officer}, ACC desk, {pack.assisted.centre}.
            </p>
          )}
          {pack.intake && <p className="mt-1 text-xs">{intakeAttribution(pack.intake)}</p>}
          {draft && <p className="mt-2 inline-block border border-ink px-2 py-0.5 text-xs font-semibold uppercase">Draft: not yet submitted</p>}
        </header>

        {audience === "complainant" && (
          <section className="print-avoid-break mt-4 rounded-md border border-ink/30 p-3 text-xs">
            <p className="font-semibold">How to use this pack</p>
            <ol className="mt-1 list-decimal space-y-0.5 pl-4">
              <li>Download the official complaint form from {ACC_CONFIG.officialGuidanceUrl.replace(/^https?:\/\//, "").replace(/\/$/, "")} and copy the details below into it, or attach this pack to it.</li>
              <li>Sign and date the form and the declaration at the end of this pack.</li>
              <li>Scan them with copies of your evidence and receipts (see the checklist), and a copy of your identification.</li>
              <li>Email everything to acc@ag.go.ke, or take it to an ACC complaint desk at a Huduma Centre. The service is free.</li>
            </ol>
          </section>
        )}

        <Section n={1} title="Complainant">
          <table className="w-full">
            <tbody>
              {row("Full name", pack.complainant_details?.name)}
              {row("Phone", pack.complainant_details?.phone)}
              {row("Email", pack.complainant_details?.email)}
              {row("County", pack.complainant_details?.county)}
              {row("ID number", "Write on the official form (not stored by HakiLens)")}
            </tbody>
          </table>
        </Section>

        <Section n={2} title="Advocate complained about">
          <table className="w-full">
            <tbody>
              {row("Name", pack.advocate_details?.name)}
              {row("LSK admission number", pack.advocate_details?.lsk_number)}
              {row("Firm", pack.advocate_details?.firm)}
            </tbody>
          </table>
        </Section>

        <Section n={3} title="Nature of the complaint">
          <table className="w-full">
            <tbody>
              {row("Category", pack.suggested_category)}
              {row("Type of legal matter", pack.case_type)}
            </tbody>
          </table>
          <p className="mt-2 font-medium">Issues raised</p>
          <ul className="list-disc pl-5">
            {pack.issues_raised.map((x, i) => (
              <li key={i}>{x}</li>
            ))}
          </ul>
        </Section>

        <Section n={4} title={pack.intake ? "What happened, in date order (as received by the ACC)" : "What happened, in date order (as stated by the complainant)"}>
          <table className="w-full">
            <thead>
              <tr className="border-b border-ink text-left text-xs uppercase tracking-wide text-muted">
                <th className="w-28 py-1">Date</th>
                <th className="py-1">Fact</th>
              </tr>
            </thead>
            <tbody>
              {pack.chronology.map((c, i) => (
                <tr key={i} className="print-avoid-break border-b border-line align-top">
                  <td className="py-1.5 pr-3 tabular-nums">{c.date}</td>
                  <td className="py-1.5">{c.fact}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </Section>

        {sharedMilestones.length > 0 && (
          <Section n={5} title="Supporting timeline entries">
            <ul className="space-y-1.5">
              {sharedMilestones.map((m) => (
                <li key={m.id} className="print-avoid-break">
                  <span className="tabular-nums text-muted">{m.occurred_on}</span> · {m.kind.replace("_", " ")}: {m.raw_text}
                  {m.advocate_advice_text && <span className="block pl-4 italic">Advocate&apos;s advice as reported: {m.advocate_advice_text}</span>}
                </li>
              ))}
            </ul>
          </Section>
        )}

        <Section n={sharedMilestones.length ? 6 : 5} title="Evidence checklist">
          <ul className="space-y-1">
            {pack.documents_list.map((d, i) => (
              <li key={i} className="flex gap-2">
                <span aria-hidden className="mt-1 inline-block h-3 w-3 shrink-0 border border-ink" />
                {d}
              </li>
            ))}
            <li className="flex gap-2">
              <span aria-hidden className="mt-1 inline-block h-3 w-3 shrink-0 border border-ink" />
              Copy of my national ID or passport
            </li>
          </ul>
        </Section>

        <Section n={sharedMilestones.length ? 7 : 6} title="Outcome sought">
          <p>{pack.outcome_sought}</p>
        </Section>

        {pack.missing_information.length > 0 && (
          <Section n={sharedMilestones.length ? 8 : 7} title="Information still to be provided">
            <ul className="list-disc pl-5">
              {pack.missing_information.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          </Section>
        )}

        <section className="print-avoid-break mt-6 border-t-2 border-ink pt-4">
          <p className="font-semibold">Declaration</p>
          <p className="mt-1">
            I declare that the information in this complaint is true to the best of my knowledge. I understand that the advocate may be given
            a copy of this complaint and an opportunity to respond.
          </p>
          <div className="mt-8 grid grid-cols-2 gap-8">
            <div>
              <div className="border-b border-ink" style={{ height: 28 }} />
              <p className="mt-1 text-xs text-muted">Signature</p>
            </div>
            <div>
              <div className="border-b border-ink" style={{ height: 28 }} />
              <p className="mt-1 text-xs text-muted">Date</p>
            </div>
          </div>
        </section>

        <footer className="mt-6 border-t border-line pt-2 text-[11px] text-muted">
          {pack.intake ? "The facts above are taken from what the ACC received and" : "The facts above are the complainant\u2019s own account and"} are allegations, not findings. This pack was organised with the help of
          HakiLens, which gives legal information, not legal advice, and is not part of the Advocates Complaints Commission.
        </footer>
      </article>
    </div>
  );
}

function Section({ n, title, children }: { n: number; title: string; children: React.ReactNode }) {
  return (
    <section className="mt-5">
      <h2 className="mb-1.5 border-b border-ink/40 pb-1 text-sm font-semibold uppercase tracking-wide">
        {n}. {title}
      </h2>
      {children}
    </section>
  );
}
