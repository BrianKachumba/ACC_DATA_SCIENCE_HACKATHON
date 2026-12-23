// ACC staff: a draft notice letter to the advocate, with the reply link. The token arrives in
// the address (it is shown only once) and must match a working link for this complaint.
import { notFound } from "next/navigation";
import { headers } from "next/headers";
import { originFromHeaders, publicBaseUrl } from "@/lib/site-url";
import { requirePageRole } from "@/lib/auth/roles";
import PrintButton from "@/components/PrintButton";
import { complaintForAdvocate, findReplyLink } from "@/lib/reply/server";
import { writeAuditFromPage } from "@/lib/reply/audit";

const longDate = (d: string) => new Date(`${d.slice(0, 10)}T00:00:00Z`).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

export default async function NoticeLetterPage({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<{ t?: string }> }) {
  const [{ id }, { t }] = await Promise.all([params, searchParams]);
  const { supabase, user, profile } = await requirePageRole(["officer", "supervisor"]);
  // Staff rights decide whether this complaint is theirs to see.
  const { data: visible } = await supabase.from("complaints").select("id").eq("id", id).maybeSingle();
  if (!visible) notFound();
  const found = t ? await findReplyLink(t) : null;
  if (!found || found.link.complaint_id !== id || found.state !== "active") {
    return (
      <div className="mx-auto max-w-xl rounded-xl border border-line bg-card p-6 text-sm">
        This letter can only be printed straight after making a reply link, because the link is shown once. Make a new reply link on the complaint&apos;s
        <strong> Advocate reply</strong> tab.
      </div>
    );
  }
  const c = (await complaintForAdvocate(id))!;
  await writeAuditFromPage(user.id, "advocate_notice_printed", id);
  const site = publicBaseUrl(originFromHeaders(await headers()));
  const url = `${site}/reply/${t}`;
  const today = new Date().toISOString();

  return (
    <div className="mx-auto max-w-3xl">
      <div className="no-print mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-line bg-card px-4 py-3 text-sm">
        <a href={`/acc/complaints/${id}`} className="text-brand underline">← Back</a>
        <span className="text-muted">A draft: check it, sign it and send it through the ACC&apos;s usual channel.</span>
        <PrintButton />
      </div>
      <article className="print-doc rounded-xl border border-line bg-white p-8 text-[13px] leading-relaxed text-ink shadow-sm">
        <p className="text-xs uppercase tracking-wider text-muted">Draft notice · prepared with HakiLens</p>
        <p className="mt-4">{longDate(today)}</p>
        <p className="mt-4">
          {c.advocate.name ?? "The advocate"}
          {c.advocate.firm ? <><br />{c.advocate.firm}</> : null}
          {c.advocate.lsk ? <><br />LSK admission number {c.advocate.lsk}</> : null}
        </p>
        <p className="mt-4 font-semibold">Re: complaint {c.reference}, received {c.received ? longDate(c.received) : ""}</p>
        <p className="mt-3">
          The Advocates Complaints Commission has received a complaint about your conduct{c.caseType ? ` in a ${c.caseType.toLowerCase()} matter` : ""}, made by{" "}
          {c.complainantName ?? "a client"}. The complaint is an allegation. The Commission has made no finding, and it will consider your response before any
          decision is made.
        </p>
        <p className="mt-3">The complaint is about: {c.category.toLowerCase()}. The issues raised are:</p>
        <ul className="mt-1 list-disc pl-6">{c.issues.map((x, i) => <li key={i}>{x}</li>)}</ul>
        <p className="mt-3">
          You are invited to respond in writing by <strong>{longDate(found.link.respond_by)}</strong>. You can read the full complaint and respond online at:
        </p>
        <p className="mt-1 break-all font-mono text-[12px]">{url}</p>
        <p className="mt-1 text-xs text-muted">
          The link works for one response, until {new Date(found.link.expires_at).toLocaleDateString("en-KE", { day: "numeric", month: "long", year: "numeric", timeZone: "Africa/Nairobi" })}. Please keep it private. You may also reply in writing to the Commission, quoting reference {c.reference}.
        </p>
        <p className="mt-6">Yours faithfully,</p>
        <div className="mt-10 w-64 border-b border-ink" />
        <p className="mt-1">{profile.full_name ?? ""}</p>
        <p>For the Advocates Complaints Commission</p>
      </article>
    </div>
  );
}
