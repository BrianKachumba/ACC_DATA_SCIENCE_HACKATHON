// Public page for the advocate's right of reply. No account: the link's token is the key.
// Shows the allegations (not the complainant's phone, email or ID) and takes one response.
import type { Metadata } from "next";
import { Card, PageHeader } from "@/components/ui";
import { auditAnonymous, complaintForAdvocate, findReplyLink } from "@/lib/reply/server";
import { createAdminClient } from "@/lib/db/admin";
import ReplyForm from "./ReplyForm";

export const metadata: Metadata = { title: "Respond to a complaint", robots: { index: false, follow: false } };
export const dynamic = "force-dynamic";

const longDate = (d: string) => new Date(`${d}T00:00:00Z`).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function ReplyPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const found = await findReplyLink(token);
  const c = found ? await complaintForAdvocate(found.link.complaint_id) : null;

  if (!found || !c) return <Notice title="This link is not valid">Please check that you copied the whole link, or contact the Advocates Complaints Commission.</Notice>;
  if (found.state === "answered") return <Notice title="Your response has been received">Thank you. The Advocates Complaints Commission has your response to complaint {c.reference}. You do not need to do anything more here.</Notice>;
  if (found.state !== "active") return <Notice title="This link no longer works">It has expired or was replaced by a newer one. Please contact the Advocates Complaints Commission and quote reference {c.reference}.</Notice>;

  if (!found.link.first_opened_at) {
    await createAdminClient().from("advocate_reply_links").update({ first_opened_at: new Date().toISOString() } as never).eq("id", found.link.id).is("first_opened_at", null);
  }
  await auditAnonymous("advocate_viewed", found.link.complaint_id);

  return (
    <div className="mx-auto max-w-3xl space-y-4">
      <PageHeader title="A complaint has been received about your conduct" subtitle={`Reference ${c.reference}. Please respond by ${longDate(found.link.respond_by)}.`} />
      <Card className="space-y-2 text-sm">
        <p>
          The Advocates Complaints Commission (ACC) has received the complaint below. <strong>It is an allegation, not a finding</strong>: no decision has been made, and
          your response will be considered before any decision is made.
        </p>
        <p>Please read it and give your account of what happened, with any documents you can share. Your response goes to ACC staff.</p>
      </Card>

      <Card className="space-y-4 text-sm">
        <dl className="grid grid-cols-1 gap-x-6 gap-y-2 sm:grid-cols-2">
          <Item label="Received">{c.received ? longDate(c.received) : "Not recorded"}</Item>
          <Item label="Category">{c.category}</Item>
          <Item label="Complainant">{[c.complainantName, c.complainantCounty].filter(Boolean).join(", ") || "Not recorded"}</Item>
          <Item label="Advocate named">{[c.advocate.name, c.advocate.lsk, c.advocate.firm].filter(Boolean).join(", ") || "Not recorded"}</Item>
          {c.caseType && <Item label="Type of legal matter">{c.caseType}</Item>}
        </dl>
        <Section title="Issues raised">
          <ul className="list-disc space-y-1 pl-5">{c.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>
        </Section>
        {c.chronology.length > 0 && (
          <Section title="What happened, as stated in the complaint">
            <table className="w-full">
              <tbody>
                {c.chronology.map((x, i) => (
                  <tr key={i} className="border-b border-line align-top">
                    <td className="w-28 py-1.5 pr-3 tabular-nums text-muted">{x.date}</td>
                    <td className="py-1.5">{x.fact}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Section>
        )}
        {c.documents.length > 0 && (
          <Section title="Documents the complainant mentions">
            <ul className="list-disc space-y-1 pl-5">{c.documents.map((x, i) => <li key={i}>{x}</li>)}</ul>
          </Section>
        )}
        {c.outcomeSought && <Section title="What the complainant asks for"><p>{c.outcomeSought}</p></Section>}
      </Card>

      <ReplyForm token={token} respondBy={longDate(found.link.respond_by)} />
      <p className="text-xs text-muted">
        This page is part of HakiLens, a complaint management system built for the ACC. It gives no verdict on any advocate. This link works for one response, until{" "}
        {new Date(found.link.expires_at).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" })}.
      </p>
    </div>
  );
}

function Notice({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={title} />
      <Card className="text-sm">{children}</Card>
    </div>
  );
}
function Item({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h2 className="mb-1 font-semibold">{title}</h2>
      {children}
    </section>
  );
}
