// The rest of a busy office for the demo: what each officer can take on, 26 complaints received by
// email, letter, phone and walk-in, and one advocate's reply, so the supervisor's assistant and
// the officer tools have something to work on. All people and advocates are fictional.
import type { SupabaseClient } from "@supabase/supabase-js";
import { dueDateFrom } from "../lib/config/acc";
import { OFFICERS, STORIES } from "../lib/evals/office-fixture";
import { rng } from "../lib/sim/queue";

const DAY = 86_400_000;
const ago = (n: number) => new Date(Date.now() - n * DAY).toISOString();
const KEYS = ["officer.achieng", "officer.mwangi", "officer.halima", "officer.kiptoo"];
const NAMES = ["Lydia Cherono", "Samson Barasa", "Esther Mumo", "Yusuf Omar", "Rebecca Akinyi", "Dennis Karanja", "Mercy Nduta", "Ibrahim Hassan", "Janet Moraa", "Collins Ouma", "Agnes Wambui", "Philip Kirui", "Salome Atieno"];
const ADVOCATES: [string, string][] = [["Joseph K. Mbithi", "DEMO/2019/0457"], ["Caroline M. Njeri", "DEMO/2016/0675"], ["Stephen Oloo", "DEMO/2011/0120"], ["Purity Wanza", "DEMO/2020/0908"], ["Kassim Bakari", "DEMO/2014/0333"], ["Naomi Jeruto", "DEMO/2008/0051"]];
const COUNTIES = ["Nairobi", "Kisumu", "Nakuru", "Mombasa", "Kiambu", "Machakos"];
const SW = "Habari. Nilimpa wakili pesa zangu lakini kazi haijafanyika na yeye hajanijibu simu. Naomba Tume inisaidie kwa sababu kesi yangu bado haijaendelea.";

export async function seedOffice(sb: SupabaseClient, staff: Record<string, string>) {
  const must = (r: { error: { message: string } | null }, what: string) => {
    if (r.error) throw new Error(`${what}: ${r.error.message}`);
  };
  const ready = await sb.from("staff_profiles").select("staff_id").limit(1);
  if (ready.error) {
    console.log("Skipped the office data: apply migration 0015_staff_tools.sql first, then run the seed again.");
    return;
  }
  must(await sb.from("staff_profiles").upsert(KEYS.map((k, i) => ({ staff_id: staff[k], languages: OFFICERS[i].languages, categories: OFFICERS[i].categories, max_open: OFFICERS[i].maxOpen, senior: OFFICERS[i].senior }))), "staff profiles");
  must(await sb.from("staff_conflicts").insert({ staff_id: staff["officer.mwangi"], lsk_number: "DEMO/2019/0457", created_by: staff["supervisor.wekesa"] }), "conflicts");

  const r = rng(2027);
  const any = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const cats = Object.keys(STORIES);
  for (let i = 0; i < 26; i++) {
    const category = cats[i % cats.length];
    const amount = (6 + Math.floor(r() * 220)) * 5000;
    const fact = any(STORIES[category]).replace("{amt}", amount.toLocaleString("en-KE"));
    // Weighted towards recent complaints, so most are on time and a few are overdue.
    const age = i < 8 ? 40 + Math.floor(r() * 45) : Math.floor(r() * 27);
    const status = i < 6 ? any(["resolved", "referred", "closed"]) : i < 8 ? "under_review" : age < 3 ? "submitted" : any(["under_review", "under_review", "under_review", "info_requested", "advocate_notified", "submitted"]);
    const officer = KEYS[Math.floor(r() * 4)];
    const by = staff[officer];
    const [advName, lsk] = i % 5 === 0 ? ADVOCATES[4] : any(ADVOCATES);
    const sw = i % 6 === 5;
    const name = NAMES[i % NAMES.length];
    const assigned = status === "submitted" && r() < 0.7 ? null : by;
    const pack = {
      complainant_details: { name, phone: null, email: null, county: any(COUNTIES) },
      case_type: "Other",
      advocate_details: { name: advName, lsk_number: lsk, firm: null },
      suggested_category: category,
      chronology: [{ date: ago(age + 60).slice(0, 7), fact, milestone_id: null, source: "from_letter" }],
      issues_raised: [fact.replace("The complainant states that ", "").replace(/^./, (c) => c.toUpperCase())],
      documents_list: ["Letters to the advocate"],
      outcome_sought: "A written explanation and a resolution.",
      missing_information: ["Proof of payment"],
    };
    const ins = await sb
      .from("complaints")
      .insert({ intake_channel: any(["email", "letter", "walk_in", "phone"]), intake_by: by, received_at: ago(age), submitted_at: ago(age), structured_json: pack, category, status, assigned_officer_id: assigned, due_date: dueDateFrom(new Date(ago(age))), clock_paused_at: status === "info_requested" ? ago(Math.min(age, 4)) : null, complainant_contact: { name, phone: null, email: null, county: null } })
      .select("id")
      .single();
    must(ins, `office complaint ${i + 1}`);
    const id = (ins.data as { id: string }).id;
    must(await sb.from("intake_sources").insert({ complaint_id: id, source_text: sw ? SW : `Dear ACC, ${pack.issues_raised[0]}`, created_by: by }), "source");
    must(await sb.from("triage_results").insert({ complaint_id: id, suggested_category: category, completeness_score: 45 + Math.floor(r() * 45), urgency: any(["high", "medium", "medium", "low"]), urgency_reason: "Demo data", missing_items_json: ["Proof of payment"], rationale: "Demo data, not written by AI.", model_used: "demo-seed (not AI)" }), "triage");
    const ev: Record<string, unknown>[] = [];
    if (status !== "submitted") ev.push({ complaint_id: id, actor_id: by, event_type: "status_change", payload_json: { from: "submitted", to: "under_review", note: null }, created_at: ago(Math.max(0, age - 1)) });
    if (["resolved", "referred", "closed"].includes(status)) ev.push({ complaint_id: id, actor_id: by, event_type: "status_change", payload_json: { from: "under_review", to: status === "closed" ? "resolved" : status, note: "The advocate replied and the matter was settled between the parties." }, created_at: ago(Math.max(0, age - 24)) });
    else if (status === "info_requested") ev.push({ complaint_id: id, actor_id: by, event_type: "info_request", payload_json: { note: "Please send proof of payment." }, created_at: ago(Math.min(age, 4)) });
    else if (status !== "submitted" && r() < 0.6) ev.push({ complaint_id: id, actor_id: by, event_type: "note", payload_json: { text: "Read the complaint and the documents." }, created_at: ago(Math.min(Math.max(0, age - 1), Math.floor(r() * 10))) });
    if (ev.length) must(await sb.from("complaint_events").insert(ev), "events");
  }

  // Kiprono's advocate has replied: this is the case to open for the brief and the letter check.
  const { data: k } = await sb.from("complaints").select("id, structured_json").eq("structured_json->complainant_details->>email", "kiprono.demo@example.com").maybeSingle();
  if (k) {
    const c = k as { id: string; structured_json: { advocate_details: { name: string | null; lsk_number: string | null } } };
    const adv = c.structured_json.advocate_details;
    const link = await sb.from("advocate_reply_links").insert({ complaint_id: c.id, token_hash: `demo-${c.id}`, advocate_name: adv.name, advocate_lsk: adv.lsk_number, created_by: staff["officer.achieng"], created_at: ago(7), respond_by: ago(-7).slice(0, 10), expires_at: ago(-20) }).select("id").single();
    must(link, "reply link");
    must(
      await sb.from("advocate_responses").insert({ complaint_id: c.id, link_id: (link.data as { id: string }).id, responder_name: adv.name ?? "Advocate", submitted_at: ago(3), response_text: "I confirm that the buyer paid 1,200,000 shillings into my client account. The transfer was registered as the client says. I deducted my agreed fee of 60,000 shillings. The balance has not been released because the land rates clearance certificate is still pending." }),
      "advocate reply",
    );
  }
  console.log("Office data loaded: 4 officers' details, 26 more complaints, one advocate's reply.");
}
