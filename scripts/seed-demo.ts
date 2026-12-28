// Load the fictional demo data into Supabase:  npm run seed
// - Deletes any previous demo accounts (emails ending .demo@example.com) and everything they own.
// - Creates 6 staff + 12 complainant accounts (email already confirmed), cases at every stage,
//   confirmed summaries, stage answers, timelines, and complaints in every status with triage.
// Uses NO AI calls. Never run against a database with real users' data you care about:
// it only touches demo accounts, but check first.
import { config } from "dotenv";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { dueDateFrom } from "../lib/config/acc";
import { seedOffice } from "./seed-office";
import { CASES, DEMO_EMAIL_SUFFIX, STAFF, email, type SeedCase } from "./seed-data";

config({ path: ".env.local" });
config();

const PASSWORD = process.env.SEED_PASSWORD || "HakiLens-Demo-2026";
const DAY = 86_400_000;
const daysAgoIso = (n: number) => new Date(Date.now() - n * DAY).toISOString();
const daysAgoDate = (n: number) => daysAgoIso(n).slice(0, 10);

function must<T>(res: { data: T | null; error: { message: string } | null }, what: string): T {
  if (res.error) throw new Error(`${what}: ${res.error.message}`);
  return res.data as T;
}

async function deleteOldDemoUsers(sb: SupabaseClient) {
  let page = 1;
  let removed = 0;
  for (;;) {
    const { data, error } = await sb.auth.admin.listUsers({ page, perPage: 1000 });
    if (error) throw new Error(`listUsers: ${error.message}`);
    const demo = data.users.filter((u) => u.email?.endsWith(DEMO_EMAIL_SUFFIX));
    // Complaints an officer registered have no case or account: remove them before the officer.
    for (let i = 0; i < demo.length; i += 50) await sb.from("complaints").delete().in("intake_by", demo.slice(i, i + 50).map((u) => u.id));
    for (const u of demo) {
      // Cases first (complaints cascade from cases), then the auth user (profile cascades).
      await sb.from("cases").delete().eq("owner_id", u.id);
      const { error: e } = await sb.auth.admin.deleteUser(u.id);
      if (e) throw new Error(`deleteUser ${u.email}: ${e.message}`);
      removed++;
    }
    if (data.users.length < 1000) break;
    page++;
  }
  return removed;
}

async function createUser(sb: SupabaseClient, key: string, fullName: string, phone: string | null, lang: "en" | "sw") {
  const res = await sb.auth.admin.createUser({
    email: email(key),
    password: PASSWORD,
    email_confirm: true,
    user_metadata: { full_name: fullName, phone: phone ?? "", preferred_language: lang, consent_version: "2026-12-v1" },
  });
  if (res.error || !res.data.user) throw new Error(`createUser ${key}: ${res.error?.message}`);
  return res.data.user.id;
}

function resolveAnswers(a: Record<string, unknown>) {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(a)) {
    out[k] = typeof v === "string" && v.startsWith("@days:") ? daysAgoDate(Number(v.slice(6))) : v;
  }
  return out;
}

async function seedCase(sb: SupabaseClient, c: SeedCase, ownerId: string, staffIds: Record<string, string>) {
  const caseRow = must(
    await sb
      .from("cases")
      .insert({
        owner_id: ownerId,
        title: c.title,
        case_type: c.caseType,
        county: c.county,
        court_or_forum: c.court,
        stage: c.stage,
        advocate_name: c.advocate?.name ?? null,
        advocate_lsk_number: c.advocate?.lsk ?? null,
        status: "active",
        created_at: daysAgoIso(Math.max(...c.milestones.map((m) => m.daysAgo), 1) + 1),
      })
      .select("id")
      .single(),
    `case ${c.key}`,
  ) as { id: string };

  must(await sb.from("case_intake").insert({ case_id: caseRow.id, raw_description: c.description, stage_selected: c.stage, language: c.language }), "intake");

  const summary = must(
    await sb
      .from("case_summaries")
      .insert({
        case_id: caseRow.id,
        ai_draft_json: { ...c.summary, confidence: "medium", missing_facts: [], prompt_version: "demo-seed", model: "demo-seed" },
        user_edited_text: c.summary,
        confirmed: true,
        confirmed_at: new Date().toISOString(),
        model_used: "demo-seed",
        version: 1,
      })
      .select("id")
      .single(),
    "summary",
  ) as { id: string };
  must(await sb.from("cases").update({ confirmed_summary_id: summary.id }).eq("id", caseRow.id), "confirm summary");

  must(await sb.from("stage_form_answers").insert({ case_id: caseRow.id, stage: c.stage, answers_json: resolveAnswers(c.answers) }), "answers");

  const milestoneIds: Record<string, string> = {};
  for (const m of c.milestones) {
    const row = must(
      await sb
        .from("milestones")
        .insert({
          case_id: caseRow.id,
          occurred_on: daysAgoDate(m.daysAgo),
          kind: m.kind,
          source: "text",
          raw_text: m.text,
          transcript_confirmed: true,
          advocate_advice_text: m.advice ?? null,
          created_at: daysAgoIso(m.daysAgo),
        })
        .select("id")
        .single(),
      `milestone ${m.ref}`,
    ) as { id: string };
    milestoneIds[m.ref] = row.id;
  }

  if (!c.complaint) return { caseId: caseRow.id, reference: null };
  const k = c.complaint;
  const submitted = new Date(Date.now() - k.submittedDaysAgo * DAY);
  const due = dueDateFrom(submitted, k.dueDays ?? 30);
  const finalCategory = k.triage?.overridden?.to ?? k.category;

  const pack = {
    complainant_details: { name: c.name, phone: c.phone, email: email(c.key), county: c.county },
    case_type: c.caseType,
    advocate_details: { name: c.advocate?.name ?? null, lsk_number: c.advocate?.lsk ?? null, firm: null },
    suggested_category: k.category,
    chronology: k.chronology.map((e) => ({ date: daysAgoDate(e.daysAgo), fact: e.fact, milestone_id: e.ref ? milestoneIds[e.ref] : null, source: "user_stated" })),
    issues_raised: k.issues,
    documents_list: k.documents,
    outcome_sought: k.outcome,
    missing_information: k.missing,
  };

  const complaint = must(
    await sb
      .from("complaints")
      .insert({
        case_id: caseRow.id,
        complainant_id: ownerId,
        category: finalCategory,
        structured_json: pack,
        status: k.status,
        submitted_at: submitted.toISOString(),
        due_date: due,
        assigned_officer_id: k.assignedTo ? staffIds[k.assignedTo] : null,
        shared_milestone_ids: k.share.map((r) => milestoneIds[r]),
        created_at: submitted.toISOString(),
      })
      .select("id, reference_number")
      .single(),
    `complaint ${c.key}`,
  ) as { id: string; reference_number: string };

  const events: Record<string, unknown>[] = [
    { complaint_id: complaint.id, actor_id: ownerId, event_type: "status_change", payload_json: { from: "draft", to: "submitted" }, created_at: submitted.toISOString() },
  ];
  for (const e of k.events ?? []) {
    const payload = Object.fromEntries(
      Object.entries(e.payload).map(([pk, pv]) => [pk, typeof pv === "string" && pv.startsWith("@staff:") ? staffIds[pv.slice(7)] : pv]),
    );
    events.push({ complaint_id: complaint.id, actor_id: staffIds[e.by], event_type: e.type, payload_json: payload, created_at: daysAgoIso(e.daysAgo) });
  }

  if (k.triage) {
    const t = k.triage;
    must(
      await sb.from("triage_results").insert({
        complaint_id: complaint.id,
        suggested_category: t.category,
        completeness_score: t.completeness,
        urgency: t.urgency,
        urgency_reason: t.urgencyReason,
        missing_items_json: t.missing,
        relevant_provisions_json: [],
        citations_json: [],
        rationale: t.rationale,
        officer_overrode: !!t.overridden,
        model_used: "demo-seed (not AI)",
        created_at: new Date(submitted.getTime() + 60_000).toISOString(),
      }),
      "triage",
    );
    if (t.overridden) {
      events.push({
        complaint_id: complaint.id,
        actor_id: staffIds[t.overridden.by],
        event_type: "ai_override",
        payload_json: { from_category: t.category, to_category: t.overridden.to, from_urgency: t.urgency, to_urgency: t.urgency, reason: t.overridden.reason },
        created_at: daysAgoIso(k.submittedDaysAgo - 3),
      });
    }
  }
  must(await sb.from("complaint_events").insert(events), "events");
  return { caseId: caseRow.id, reference: complaint.reference_number };
}

async function main() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error("Set NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY in .env.local");
  const sb = createClient(url, key, { auth: { persistSession: false, autoRefreshToken: false } });

  const removed = await deleteOldDemoUsers(sb);
  if (removed) console.log(`Removed ${removed} old demo accounts.`);

  const staffIds: Record<string, string> = {};
  for (const s of STAFF) {
    const id = await createUser(sb, s.key, s.name, null, "en");
    must(await sb.from("profiles").update({ role: s.role }).eq("id", id), `role ${s.key}`);
    staffIds[s.key] = id;
  }

  const rows: string[][] = [];
  for (const c of CASES) {
    const id = await createUser(sb, c.key, c.name, c.phone, c.language);
    const r = await seedCase(sb, c, id, staffIds);
    rows.push([email(c.key), c.stage, c.complaint ? `${r.reference} (${c.complaint.status})` : "no complaint", c.title]);
  }

  await seedOffice(sb, staffIds);

  console.log(`\nDemo data loaded. Password for every account: ${PASSWORD}\n`);
  console.log("STAFF");
  for (const s of STAFF) console.log(`  ${s.role.padEnd(11)} ${email(s.key)}`);
  console.log("\nCOMPLAINANTS");
  for (const r of rows) console.log(`  ${r[0].padEnd(32)} ${r[1]}  ${r[2].padEnd(34)} ${r[3]}`);
  console.log("\nSee docs/TESTING.md for what to test with each account.");
}

main().catch((e) => {
  console.error("✗", e.message ?? e);
  process.exit(1);
});
