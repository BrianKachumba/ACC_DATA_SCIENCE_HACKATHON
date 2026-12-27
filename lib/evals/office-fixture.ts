// A made-up office for tests, benchmarks and the demo: fictional officers, advocates (DEMO/
// numbers) and complaints, the same every time for the same seed.
import { rng } from "@/lib/sim/queue";
import type { StaffMember } from "@/lib/office/planner";
import type { OfficeCase, OfficeState } from "@/lib/office/state";

const DAY = 86_400_000;
const add = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

export const STORIES: Record<string, string[]> = {
  "Handling of client money": [
    "The complainant states that the buyer paid {amt} shillings into the advocate's account for a plot and the money has not been released since the transfer was registered.",
    "The complainant states that an insurer sent a settlement of {amt} shillings to the advocate after a road accident and only part of it was passed on.",
    "The complainant states that {amt} shillings of rent collected by the advocate for the estate has not been accounted for.",
  ],
  "Fees or overcharging": ["The complainant states that a fee note of {amt} shillings was sent after a much lower fee had been agreed for a succession case.", "The complainant states that the advocate asked for a further {amt} shillings before attending the next hearing."],
  "Delay or failure to act": ["The complainant states that {amt} shillings was paid to file a suit about unpaid wages and the court registry says nothing was filed.", "The complainant states that the title deed transfer has not moved for many months after {amt} shillings was paid."],
  "Failure to communicate": ["The complainant states that calls and messages have not been answered since {amt} shillings was paid as deposit.", "The complainant states that judgment was delivered and the advocate did not tell them until the time to appeal had passed."],
  "Failure to release client file or documents": ["The complainant states that the original title deed was handed to the advocate and has not been returned.", "The complainant states that the advocate will not release the court file to a new advocate until {amt} shillings is paid."],
  "Professional misconduct or negligence": ["The complainant states that the advocate missed three hearings and the case was dismissed.", "The complainant states that the appeal was filed out of time."],
  "Conflict of interest": ["The complainant states that the advocate also acts for the other brother in the same land case."],
};
export const OFFICERS: Omit<StaffMember, "id">[] = [
  { name: "Officer Achieng Owino", role: "officer", languages: ["en"], categories: ["Handling of client money", "Fees or overcharging"], maxOpen: 12, senior: true, away: [], conflicts: [] },
  { name: "Officer David Mwangi", role: "officer", languages: ["en", "sw"], categories: ["Delay or failure to act", "Failure to communicate"], maxOpen: 12, senior: false, away: [], conflicts: ["DEMO/2019/0457"] },
  { name: "Officer Halima Noor", role: "officer", languages: ["en", "sw"], categories: ["Failure to release client file or documents"], maxOpen: 10, senior: false, away: [], conflicts: [] },
  { name: "Officer Brian Kiptoo", role: "officer", languages: ["en"], categories: ["Professional misconduct or negligence", "Conflict of interest"], maxOpen: 10, senior: true, away: [], conflicts: [] },
];
export const COUNTIES = ["Nairobi", "Kisumu", "Nakuru", "Mombasa", "Kiambu", "Machakos"];
const LSK = ["DEMO/2019/0457", "DEMO/2016/0675", "DEMO/2011/0120", "DEMO/2020/0908", "DEMO/2014/0333", "DEMO/2008/0051", "DEMO/2017/0712"];

export function makeOffice(seed: number, opts: { cases?: number; today?: string; officers?: number } = {}): OfficeState {
  const r = rng(seed);
  const today = opts.today ?? "2026-12-28";
  const any = <T,>(xs: T[]) => xs[Math.floor(r() * xs.length)];
  const staff: StaffMember[] = (opts.officers ? Array.from({ length: opts.officers }, (_, i) => ({ ...OFFICERS[i % OFFICERS.length], name: i < 4 ? OFFICERS[i].name : `Officer Extra${i} Person${i}` })) : OFFICERS).map((s, i) => ({ ...s, id: `s${i + 1}` }));
  staff.push({ id: "sup", name: "Supervisor Esther Wekesa", role: "supervisor", languages: ["en", "sw"], categories: [], maxOpen: 5, senior: true, away: [], conflicts: [] });
  const officers = staff.filter((s) => s.role === "officer");
  const cats = Object.keys(STORIES);
  const cases: OfficeCase[] = Array.from({ length: opts.cases ?? 48 }, (_, i) => {
    const category = any(cats);
    const amount = (4 + Math.floor(r() * 240)) * 5000;
    const story = any(STORIES[category]);
    const age = Math.floor(r() * 80);
    const received = add(today, -age);
    const u = r();
    const finishedNow = age > 25 && u < 0.45;
    const status = finishedNow ? any(["resolved", "referred", "closed", "closed"]) : age < 4 ? "submitted" : any(["submitted", "under_review", "under_review", "under_review", "info_requested", "advocate_notified"]);
    const open = !["resolved", "referred", "closed"].includes(status);
    const due = add(received, 30);
    const taken = status !== "submitted" || r() < 0.4;
    const daysToDue = open ? Math.round((Date.parse(due) - Date.parse(today)) / DAY) : null;
    const asked = status === "advocate_notified" || (!open && r() < 0.85);
    return {
      id: `c${i + 1}`,
      reference: `ACC-2026-${String(300 + i).padStart(6, "0")}`,
      category: status === "submitted" && r() < 0.3 ? null : category,
      urgency: any(["high", "medium", "medium", "low"] as const),
      due,
      status,
      language: r() < 0.25 ? "sw" : "en",
      lsk: r() < 0.85 ? any(LSK) : null,
      assigned: taken ? any(officers).id : null,
      needsSenior: false,
      open,
      county: any(COUNTIES),
      channel: any(["portal", "portal", "email", "letter", "walk_in", "phone"]),
      received,
      finished: open ? null : add(received, 10 + Math.floor(r() * Math.max(1, age - 10))),
      amount: story.includes("{amt}") ? amount : 0,
      sameAdvocate: 0,
      daysToDue,
      idleDays: Math.min(age, Math.floor(r() * 24)),
      advocateAsked: asked,
      advocateReplied: asked && r() < 0.6,
      infoOutstanding: status === "info_requested",
      outcomeNote: !open,
      complainantTold: !open && r() < 0.9,
      lettersWaiting: open && r() < 0.06 ? 1 : 0,
      text: story.replace("{amt}", amount.toLocaleString("en-KE")),
      rules: [],
      actions: [],
    } satisfies OfficeCase;
  });
  for (const c of cases) c.sameAdvocate = c.lsk ? cases.filter((x) => x.lsk === c.lsk).length : 0;
  return { today, staff, cases, rules: [] };
}
