// The supervisor agent's tools. Each one is ordinary code over the office's data: the numbers in
// an answer come from here, never from the AI. Tools either read, or prepare a proposal that waits
// for the supervisor. None of them can change anything.
import { z } from "zod";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { STATUS_LABELS, type ComplaintStatus } from "@/lib/workflow/status";
import { findLinks, nearest } from "@/lib/staff/linked";
import { repeatTest } from "@/lib/warnings";
import { ACC_CONFIG } from "@/lib/config/acc";
import { DEFAULT_ASSUMPTIONS, forecast, type Scenario } from "./forecast";
import { RULE_TEXT, STRATEGY, checkPlan, solvePlan, type Plan, type StaffMember, type Strategy } from "./planner";
import { OfficeRule, readBack, ruleApplies } from "./rules";
import type { OfficeCase, OfficeState } from "./state";

/** What the supervisor sees of a plan. Never read when it is approved: only `moves` and `away` are. */
export type PlanView = {
  late_with_plan: number;
  late_if_nothing_moves: number | null;
  days: number;
  /** Cases of the officer who is away that stay with them. */
  stays: number;
  moves: { reference: string; about: string; from: string | null; to: string; why: string }[];
  not_placed: { reference: string; why: string }[];
};

export type Proposal =
  | { kind: "reassign"; title: string; detail: string[]; payload: { moves: { caseId: string; reference: string; from: string | null; to: string }[]; away?: { staffId: string; from: string; to: string } | null; view?: PlanView } }
  | { kind: "rule"; title: string; detail: string[]; payload: { rule: OfficeRule; readback: string } }
  | { kind: "send_back"; title: string; detail: string[]; payload: { caseId: string; reference: string; reason: string } };

export type ToolContext = { state: OfficeState; plans: Map<string, { plan: Plan; pool: string[]; away: { staffId: string; from: string; to: string } | null; late: number; lateNow: number | null }>; proposals: Proposal[]; best?: string };
export const newContext = (state: OfficeState): ToolContext => ({ state, plans: new Map(), proposals: [] });

const DATE = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const pct = (x: number) => `${Math.round(x * 100)}%`;
const r1 = (x: number) => Math.round(x * 10) / 10;
const DAY = 86_400_000;
const isoPlus = (d: string, n: number) => new Date(Date.parse(d) + n * DAY).toISOString().slice(0, 10);

export function findOfficer(staff: StaffMember[], name: string): StaffMember | null {
  const words = name.toLowerCase().replace(/\bofficer\b|\bsupervisor\b/g, "").trim().split(/\s+/).filter(Boolean);
  const hits = staff.filter((s) => s.role === "officer" && words.length && words.every((w) => s.name.toLowerCase().split(/\s+/).includes(w)));
  return hits.length === 1 ? hits[0] : null;
}
const nameOf = (st: OfficeState, id: string | null) => (id ? (st.staff.find((s) => s.id === id)?.name ?? "former staff") : "no officer yet");

export const Filters = z
  .object({
    status: z.enum(["open", "finished", "submitted", "under_review", "info_requested", "advocate_notified", "resolved", "referred", "closed"]).default("open"),
    officer: z.string().nullish(),
    unassigned: z.boolean().nullish(),
    overdue: z.boolean().nullish(),
    due_within_days: z.number().int().min(0).max(120).nullish(),
    urgency: z.enum(["high", "medium", "low"]).nullish(),
    category: z.enum(COMPLAINT_CATEGORIES).nullish(),
    county: z.string().max(40).nullish(),
    language: z.enum(["en", "sw"]).nullish(),
    channel: z.enum(["portal", "email", "letter", "walk_in", "phone"]).nullish(),
    amount_over: z.number().nullish(),
    idle_days_over: z.number().int().nullish(),
    received_from: DATE.nullish(),
    received_to: DATE.nullish(),
  })
  .strict();
type Filters = z.infer<typeof Filters>;

function filterCases(st: OfficeState, f: Filters): OfficeCase[] | string {
  let who: StaffMember | null = null;
  if (f.officer) {
    who = findOfficer(st.staff, f.officer);
    if (!who) return `No single officer matches "${f.officer.slice(0, 40)}". Officers: ${st.staff.filter((s) => s.role === "officer").map((s) => s.name).join(", ")}.`;
  }
  return st.cases.filter(
    (c) =>
      (f.status === "open" ? c.open : f.status === "finished" ? !c.open : c.status === f.status) &&
      (!who || c.assigned === who.id) &&
      (f.unassigned == null || !c.assigned === f.unassigned) &&
      (f.overdue == null || (c.open && c.daysToDue !== null && c.daysToDue < 0) === f.overdue) &&
      (f.due_within_days == null || (c.daysToDue !== null && c.daysToDue <= f.due_within_days && c.daysToDue >= 0)) &&
      (!f.urgency || c.urgency === f.urgency) &&
      (!f.category || c.category === f.category) &&
      (!f.county || (c.county ?? "").toLowerCase() === f.county.toLowerCase()) &&
      (!f.language || c.language === f.language) &&
      (!f.channel || c.channel === f.channel) &&
      (f.amount_over == null || c.amount > f.amount_over) &&
      (f.idle_days_over == null || (c.open && c.idleDays > f.idle_days_over)) &&
      (!f.received_from || c.received >= f.received_from) &&
      (!f.received_to || c.received <= f.received_to),
  );
}
const dueText = (c: OfficeCase) => (c.daysToDue === null ? "no due date" : c.daysToDue < 0 ? `${-c.daysToDue} day${c.daysToDue === -1 ? "" : "s"} overdue` : c.daysToDue === 0 ? "due today" : `due in ${c.daysToDue} day${c.daysToDue === 1 ? "" : "s"}`);
const row = (st: OfficeState, c: OfficeCase) => ({ reference: c.reference, category: c.category ?? "Not yet categorised", status: STATUS_LABELS[c.status as ComplaintStatus], urgency: c.urgency, officer: nameOf(st, c.assigned), due: dueText(c), idle_days: c.idleDays });

type Tool<S extends z.ZodTypeAny> = { description: string; input: S; run: (a: z.infer<S>, cx: ToolContext) => Record<string, unknown> };
const tool = <S extends z.ZodTypeAny>(t: Tool<S>) => t;

const OPEN_ALL: Filters = { status: "open" };

export const TOOLS = {
  office_today: tool({
    description: "The state of the office today: open, overdue, due this week, unassigned and stuck cases, letters waiting for approval, and how many cases each officer holds. Use for 'what needs my attention' or a daily briefing.",
    input: z.object({}).strict(),
    run: (_a, { state: st }) => {
      const open = st.cases.filter((c) => c.open);
      const overdue = open.filter((c) => c.daysToDue !== null && c.daysToDue < 0);
      const soon = open.filter((c) => c.daysToDue !== null && c.daysToDue >= 0 && c.daysToDue <= 7);
      const none = open.filter((c) => !c.assigned);
      const stuck = open.filter((c) => c.idleDays > 14 && c.status !== "info_requested");
      const toClose = st.cases.filter((c) => c.status === "resolved" || c.status === "referred");
      const flagged = open.filter((c) => c.actions.includes("flag_supervisor"));
      const top = [...open].sort((a, b) => Number(b.urgency === "high") - Number(a.urgency === "high") || (a.daysToDue ?? 99) - (b.daysToDue ?? 99)).filter((c) => (c.daysToDue ?? 99) <= 7 || !c.assigned).slice(0, 5);
      return {
        open: open.length,
        overdue: overdue.length,
        due_in_7_days: soon.length,
        no_officer: none.length,
        no_action_for_over_14_days: stuck.length,
        waiting_for_you_to_close: toClose.length,
        letters_waiting_for_approval: st.cases.reduce((a, c) => a + c.lettersWaiting, 0),
        flagged_by_your_rules: flagged.length,
        look_at_first: top.map((c) => row(st, c)),
        cases_per_officer: st.staff.filter((s) => s.role === "officer").map((s) => ({ officer: s.name, open: open.filter((c) => c.assigned === s.id).length, limit: s.maxOpen, away_now: s.away.some((a) => a.from <= st.today && st.today <= a.to) })),
      };
    },
  }),

  count_cases: tool({
    description: "Count cases, optionally grouped (by category, county, status, officer, urgency, language, channel or month received) after applying filters. Use for 'how many', 'which county has the most'.",
    input: Filters.extend({ group_by: z.enum(["none", "category", "county", "status", "officer", "urgency", "language", "channel", "month"]).default("none") }).strict(),
    run: ({ group_by, ...f }, { state: st }) => {
      const cs = filterCases(st, f);
      if (typeof cs === "string") return { error: cs };
      if (group_by === "none") return { total: cs.length };
      const key = (c: OfficeCase) =>
        group_by === "category" ? (c.category ?? "Not yet categorised") : group_by === "county" ? (c.county ?? "Not given") : group_by === "status" ? STATUS_LABELS[c.status as ComplaintStatus] : group_by === "officer" ? nameOf(st, c.assigned) : group_by === "urgency" ? c.urgency : group_by === "language" ? (c.language === "sw" ? "Kiswahili" : "English") : group_by === "channel" ? c.channel.replace("_", "-") : c.received.slice(0, 7);
      const m = new Map<string, number>();
      for (const c of cs) m.set(key(c), (m.get(key(c)) ?? 0) + 1);
      const groups = [...m].map(([name, count]) => ({ name, count })).sort((a, b) => (group_by === "month" ? (a.name < b.name ? -1 : 1) : b.count - a.count || (a.name < b.name ? -1 : 1)));
      return { total: cs.length, grouped_by: group_by, groups };
    },
  }),

  list_cases: tool({
    description: "List cases that match filters, most urgent and soonest due first. Use when the supervisor wants to see which cases.",
    input: Filters.extend({ limit: z.number().int().min(1).max(20).default(10) }).strict(),
    run: ({ limit, ...f }, { state: st }) => {
      const cs = filterCases(st, f);
      if (typeof cs === "string") return { error: cs };
      const s = [...cs].sort((a, b) => (a.daysToDue ?? 999) - (b.daysToDue ?? 999) || Number(b.urgency === "high") - Number(a.urgency === "high"));
      return { total: cs.length, shown: Math.min(limit, cs.length), cases: s.slice(0, limit).map((c) => row(st, c)) };
    },
  }),

  plan_work: tool({
    description: "Work out who should take which cases. Give officer with from and to when someone is going away: their cases are shared out. With no officer, it places the unassigned cases (or rebalances everyone if rebalance is true). An exact solver returns up to three plans that break no rule, each with the number of late cases to expect, next to leaving everything as it is. Then call propose_plan with the best one (best_plan is the one with the fewest late cases).",
    input: z.object({ officer: z.string().nullish(), from: DATE.nullish(), to: DATE.nullish(), rebalance: z.boolean().nullish() }).strict(),
    run: (a, cx) => {
      const st = cx.state;
      const open = st.cases.filter((c) => c.open);
      let staff = st.staff;
      let away: { staffId: string; from: string; to: string } | null = null;
      let pool: string[];
      if (a.officer) {
        const who = findOfficer(st.staff, a.officer);
        if (!who) return { error: `No single officer matches "${a.officer.slice(0, 40)}". Officers: ${st.staff.filter((s) => s.role === "officer").map((s) => s.name).join(", ")}.` };
        const from = a.from ?? st.today;
        const to = a.to ?? isoPlus(from, 6);
        if (to < from) return { error: "The end date is before the start date." };
        away = { staffId: who.id, from, to };
        staff = st.staff.map((s) => (s.id === who.id ? { ...s, away: [...s.away, { from, to }] } : s));
        pool = open.filter((c) => c.assigned === who.id).map((c) => c.id);
      } else pool = a.rebalance ? open.map((c) => c.id) : open.filter((c) => !c.assigned).map((c) => c.id);
      if (!pool.length) return { cases_to_place: 0, note: a.officer ? "That officer holds no open cases." : "Every open case already has an officer." };
      const P = new Set(pool);
      // What each plan does to deadlines, on the same draws, next to doing nothing.
      const late = (reassign?: Record<string, string>) => r1(forecast(staff, open, st.today, { days: 60, runs: 400, scenario: { reassign } }).late.mean);
      const left = away ? late() : null;
      const seen = new Set<string>();
      const plans: Record<string, unknown>[] = [];
      for (const strategy of Object.keys(STRATEGY) as Strategy[]) {
        const plan = solvePlan(staff, open, P, st.today, strategy);
        const sig = plan.assignments.map((x) => `${x.caseId}>${x.to}`).join();
        if (seen.has(sig)) continue;
        seen.add(sig);
        const broken = checkPlan(staff, open, P, plan.assignments, st.today);
        if (broken.length) continue; // never shown: the independent check disagrees with the solver
        const id = "ABC"[plans.length];
        const expected = late(Object.fromEntries(plan.assignments.map((x) => [x.caseId, x.to])));
        cx.plans.set(id, { plan, pool, away, late: expected, lateNow: left });
        plans.push({
          plan: id,
          aim: STRATEGY[strategy].label,
          cases_moved: plan.moves,
          late_cases_expected: expected,
          cases_not_placed: plan.unplaced.length,
          not_placed: plan.unplaced.slice(0, 5).map((u) => ({ reference: u.reference, why: summariseReasons(u.reasons) })),
          load_after: plan.load.map((l) => ({ officer: l.name, before: l.before, after: l.after, limit: l.limit })),
          moves: plan.assignments.filter((x) => x.from !== x.to).slice(0, 15).map((x) => ({ reference: x.reference, to: nameOf(st, x.to), why: x.why.join(", ") || "has room" })),
        });
      }
      const best = [...plans].sort((x, y) => Number(x.late_cases_expected) - Number(y.late_cases_expected) || Number(x.cases_moved) - Number(y.cases_moved))[0];
      cx.best = best?.plan as string | undefined;
      return { ...(best ? { best_plan: best.plan } : {}), ...(left !== null ? { days_ahead: 60, late_cases_expected_if_nothing_moves: left, moving_helps: !!best && Number(best.late_cases_expected) < left } : {}), ...(away ? { away: { officer: nameOf(st, away.staffId), from: away.from, to: away.to } } : {}), cases_to_place: pool.length, rules_broken: 0, plans };
    },
  }),

  propose_plan: tool({
    description: "Put one of the plans from plan_work in front of the supervisor for approval. Nothing changes until they approve.",
    input: z.object({ plan: z.enum(["A", "B", "C", "best"]) }).strict(),
    run: ({ plan }, cx) => {
      const id = plan === "best" ? (cx.best ?? "A") : plan;
      const p = cx.plans.get(id);
      if (!p) return { error: `There is no plan ${id}. Call plan_work first.` };
      const moves = p.plan.assignments.filter((x) => x.from !== x.to).map((x) => ({ caseId: x.caseId, reference: x.reference, from: x.from, to: x.to }));
      if (!moves.length) return { note: "This plan moves nothing, so there is nothing to approve." };
      const n = moves.length;
      cx.proposals.push({
        kind: "reassign",
        title: p.away ? `Cover for ${nameOf(cx.state, p.away.staffId)}, ${p.away.from} to ${p.away.to}: move ${n} case${n > 1 ? "s" : ""}` : `Assign ${n} case${n > 1 ? "s" : ""}`,
        detail: [...moves.map((m) => `${m.reference}: ${nameOf(cx.state, m.from)} → ${nameOf(cx.state, m.to)}`), ...p.plan.unplaced.map((u) => `${u.reference}: no officer fits (${summariseReasons(u.reasons)})`)],
        payload: {
          moves,
          away: p.away,
          view: {
            late_with_plan: p.late,
            late_if_nothing_moves: p.lateNow,
            days: 60,
            stays: p.pool.length - n - p.plan.unplaced.length,
            moves: p.plan.assignments.filter((x) => x.from !== x.to).map((x) => ({ reference: x.reference, about: cx.state.cases.find((c) => c.id === x.caseId)?.category ?? "Not yet categorised", from: x.from ? nameOf(cx.state, x.from) : null, to: nameOf(cx.state, x.to), why: x.why.join(", ") || "has room" })),
            not_placed: p.plan.unplaced.map((u) => ({ reference: u.reference, why: summariseReasons(u.reasons) })),
          },
        },
      });
      return { waiting_for_approval: true, cases: n };
    },
  }),

  forecast_deadlines: tool({
    description: "Play the real backlog forward 1,000 times to estimate how many cases will finish late. Compares today's situation with a change: an officer away (officer, from, to), using a plan (A, B or C from plan_work), extra officers, or more or fewer complaints (arrivals_change_percent).",
    input: z.object({ days: z.number().int().min(14).max(180).default(90), officer: z.string().nullish(), from: DATE.nullish(), to: DATE.nullish(), use_plan: z.enum(["A", "B", "C"]).nullish(), extra_officers: z.number().int().min(-3).max(10).nullish(), arrivals_change_percent: z.number().min(-90).max(300).nullish() }).strict(),
    run: (a, cx) => {
      const st = cx.state;
      const open = st.cases.filter((c) => c.open);
      if (!st.staff.some((s) => s.role === "officer")) return { error: "There are no officers on file." };
      const say = (f: ReturnType<typeof forecast>) => ({ chance_of_at_least_one_late: pct(f.anyLate), cases_late_average: r1(f.late.mean), cases_late_likely_range: `${f.late.low} to ${f.late.high}`, new_complaints_late_average: r1(f.newLate), most_at_risk: f.risk.filter((r) => r.pLate >= 0.3).slice(0, 5).map((r) => ({ reference: r.reference, chance_late: pct(r.pLate) })) });
      const base = forecast(st.staff, open, st.today, { days: a.days });
      const sc: Scenario = {};
      const words: string[] = [];
      let who: StaffMember | null = null;
      if (a.officer) {
        who = findOfficer(st.staff, a.officer);
        if (!who) return { error: `No single officer matches "${a.officer.slice(0, 40)}".` };
        const from = a.from ?? st.today;
        const to = a.to ?? isoPlus(from, 13);
        sc.away = [{ staffId: who.id, from, to }];
        words.push(`${who.name} away ${from} to ${to}`);
      }
      const plan = a.use_plan ? cx.plans.get(a.use_plan) : null;
      if (a.use_plan && !plan) return { error: `There is no plan ${a.use_plan}. Call plan_work first.` };
      if (plan?.away && !sc.away) {
        sc.away = [plan.away];
        words.push(`${nameOf(st, plan.away.staffId)} away ${plan.away.from} to ${plan.away.to}`);
      }
      const withoutPlan = plan && sc.away ? forecast(st.staff, open, st.today, { days: a.days, scenario: { ...sc } }) : null;
      if (plan) {
        sc.reassign = Object.fromEntries(plan.plan.assignments.map((x) => [x.caseId, x.to]));
        words.push(`plan ${a.use_plan} used`);
      }
      let staff = st.staff;
      if (a.extra_officers && a.extra_officers > 0) {
        sc.extraOfficers = a.extra_officers;
        words.push(`${a.extra_officers} more officer${a.extra_officers > 1 ? "s" : ""}`);
      } else if (a.extra_officers && a.extra_officers < 0) {
        const off = [...st.staff.filter((s) => s.role === "officer")].slice(a.extra_officers);
        staff = st.staff.filter((s) => !off.includes(s));
        words.push(`${-a.extra_officers} fewer officer${a.extra_officers < -1 ? "s" : ""}`);
      }
      if (a.arrivals_change_percent) {
        sc.arrivalFactor = 1 + a.arrivals_change_percent / 100;
        words.push(`${Math.abs(a.arrivals_change_percent)}% ${a.arrivals_change_percent > 0 ? "more" : "fewer"} new complaints`);
      }
      return {
        days: a.days,
        runs: base.runs,
        already_overdue: base.alreadyLate,
        as_things_are: say(base),
        ...(withoutPlan ? { away_and_no_plan: say(withoutPlan) } : {}),
        ...(words.length ? { change: words.join("; "), with_the_change: say(forecast(staff, open, st.today, { days: a.days, scenario: sc })) } : {}),
        assumptions: `${DEFAULT_ASSUMPTIONS.hoursPerCase} officer hours a case, ${DEFAULT_ASSUMPTIONS.hoursPerDay} casework hours a day (not yet measured at the ACC)`,
      };
    },
  }),

  find_patterns: tool({
    description: "Look for patterns across complaints: the same advocate named unusually often, and complaints that tell a similar story.",
    input: z.object({}).strict(),
    run: (_a, { state: st }) => {
      const { windowDays, minComplaints, practisingAdvocates } = ACC_CONFIG.supervisorWarnings;
      const since = isoPlus(st.today, -windowDays);
      const recent = st.cases.filter((c) => c.received >= since);
      const by = new Map<string, OfficeCase[]>();
      for (const c of recent) if (c.lsk) by.set(c.lsk, [...(by.get(c.lsk) ?? []), c]);
      const inWindow = [...by.values()].reduce((a, x) => a + x.length, 0);
      const links = findLinks(st.cases.map((c) => ({ id: c.id, text: c.text, lsk: c.lsk })));
      const ref = new Map(st.cases.map((c) => [c.id, c.reference]));
      return {
        days: windowDays,
        advocates_named_repeatedly: [...by]
          .filter(([, cs]) => cs.length >= minComplaints)
          .map(([lsk, cs]) => {
            const ids = new Set(cs.map((c) => c.id));
            const alike = links.filter((l) => ids.has(l.a) && ids.has(l.b));
            return { advocate_number: lsk, complaints: cs.length, references: cs.map((c) => c.reference), unusual: repeatTest(cs.length, inWindow, practisingAdvocates).unusual, telling_a_similar_story: new Set(alike.flatMap((l) => [l.a, l.b])).size };
          })
          .sort((a, b) => b.complaints - a.complaints),
        similar_stories_other_advocates: links.filter((l) => !l.sameAdvocate).slice(0, 5).map((l) => ({ references: [ref.get(l.a), ref.get(l.b)], more_alike_than: `${Math.floor(l.percentile * 100)}% of pairs` })),
        note: "Complaints received, not findings.",
      };
    },
  }),

  check_case: tool({
    description: "Check one case before the supervisor closes it: was the advocate asked, did they answer, is there an outcome note, was the complainant told, and how were the most similar finished cases handled. Needs the case reference.",
    input: z.object({ reference: z.string().max(30) }).strict(),
    run: ({ reference }, { state: st }) => {
      const c = st.cases.find((x) => x.reference.toUpperCase() === reference.toUpperCase().trim());
      if (!c) return { error: `No case has the reference ${reference.slice(0, 30)}.` };
      const steps = [
        { step: "The advocate was asked to respond", done: c.advocateAsked || c.advocateReplied },
        { step: "The advocate answered", done: c.advocateReplied },
        { step: "The complainant answered every request", done: !c.infoOutstanding },
        { step: "An outcome note explains the result", done: c.outcomeNote },
        { step: "The complainant has been told", done: c.complainantTold },
        { step: "No letter is waiting for approval", done: c.lettersWaiting === 0 },
      ];
      const done = st.cases.filter((x) => x.id !== c.id && ["resolved", "referred", "closed"].includes(x.status));
      const near = nearest([c, ...done].map((x) => ({ id: x.id, text: x.text, lsk: x.lsk })), c.id, 3).map((n) => done.find((d) => d.id === n.other)!);
      const same = near.filter((n) => n.status === c.status).length;
      return {
        case: row(st, c),
        steps,
        missing: steps.filter((s) => !s.done).map((s) => s.step),
        ready_to_close: ["resolved", "referred"].includes(c.status) && steps.every((s) => s.done || s.step === "The advocate answered"),
        most_similar_finished_cases: near.map((n) => ({ reference: n.reference, outcome: STATUS_LABELS[n.status as ComplaintStatus] })),
        ...(near.length && ["resolved", "referred"].includes(c.status) && same === 0 ? { note: "The most similar finished cases ended differently. Worth a look; it may be right." } : {}),
      };
    },
  }),

  send_back: tool({
    description: "Prepare sending a resolved or referred case back to its officer, with the reason. The supervisor must approve.",
    input: z.object({ reference: z.string().max(30), reason: z.string().min(5).max(500) }).strict(),
    run: ({ reference, reason }, cx) => {
      const c = cx.state.cases.find((x) => x.reference.toUpperCase() === reference.toUpperCase().trim());
      if (!c) return { error: `No case has the reference ${reference.slice(0, 30)}.` };
      if (!["resolved", "referred"].includes(c.status)) return { error: `${c.reference} is not resolved or referred, so there is nothing to send back.` };
      cx.proposals.push({ kind: "send_back", title: `Send ${c.reference} back to ${nameOf(cx.state, c.assigned)}`, detail: [reason], payload: { caseId: c.id, reference: c.reference, reason } });
      return { waiting_for_approval: true, reference: c.reference };
    },
  }),

  make_rule: tool({
    description:
      "Turn an office rule the supervisor describes into a strict rule for approval. 'when' may use only: categories, amount_over (KSh), counties, urgency, language, channel, same_advocate_at_least, due_within_days, unassigned. 'then' may use only: flag_supervisor, senior_only, check_letters, check_before_closing. If any part cannot be expressed this way, leave it out and list it in cannot.",
    input: OfficeRule.extend({ cannot: z.array(z.string().max(200)).max(5).nullish() }).strict(),
    run: ({ cannot, ...rule }, cx) => {
      const readback = readBack(rule);
      const now = cx.state.cases.filter((c) => c.open && ruleApplies(rule, { category: c.category, amount: c.amount, county: c.county, urgency: c.urgency, language: c.language, channel: c.channel, sameAdvocate: c.sameAdvocate, daysToDue: c.daysToDue, assigned: !!c.assigned }));
      cx.proposals.push({ kind: "rule", title: "New office rule", detail: [readback, `Today it would apply to ${now.length} open case${now.length === 1 ? "" : "s"}.`, ...(cannot ?? []).map((x) => `Cannot be enforced: ${x}`)], payload: { rule, readback } });
      return { waiting_for_approval: true, reads_as: readback, applies_today_to: now.length, ...(cannot?.length ? { cannot_enforce: cannot } : {}) };
    },
  }),

  quarter_report: tool({
    description: "The numbers for a quarterly report: received, finished, by category, by outcome, how long cases took. year and quarter (1 to 4); leave out for the current quarter.",
    input: z.object({ year: z.number().int().min(2020).max(2100).nullish(), quarter: z.number().int().min(1).max(4).nullish() }).strict(),
    run: (a, { state: st }) => {
      const y = a.year ?? Number(st.today.slice(0, 4));
      const q = a.quarter ?? Math.ceil(Number(st.today.slice(5, 7)) / 3);
      const from = `${y}-${String(q * 3 - 2).padStart(2, "0")}-01`;
      const to = new Date(Date.UTC(y, q * 3, 0)).toISOString().slice(0, 10);
      const inQ = (d: string | null) => !!d && d >= from && d <= to;
      const received = st.cases.filter((c) => inQ(c.received));
      const finished = st.cases.filter((c) => inQ(c.finished));
      const days = finished.map((c) => Math.round((Date.parse(c.finished!) - Date.parse(c.received)) / DAY)).sort((m, n) => m - n);
      const count = (xs: string[]) => [...new Set(xs)].map((name) => ({ name, count: xs.filter((x) => x === name).length })).sort((m, n) => n.count - m.count);
      return {
        period: `${from} to ${to}`,
        received: received.length,
        finished: finished.length,
        resolved: finished.filter((c) => c.status === "resolved" || c.status === "closed").length,
        referred: finished.filter((c) => c.status === "referred").length,
        median_days_to_finish: days.length ? days[Math.floor((days.length - 1) / 2)] : null,
        by_category: count(received.map((c) => c.category ?? "Not yet categorised")),
        by_how_received: count(received.map((c) => c.channel.replace("_", "-"))),
        open_at_the_end: st.cases.filter((c) => c.received <= to && (!c.finished || c.finished > to)).length,
      };
    },
  }),
} as const;
export type ToolName = keyof typeof TOOLS;

function summariseReasons(rs: { rules: string[] }[]): string {
  const m = new Map<string, number>();
  for (const r of rs) for (const x of r.rules) m.set(x, (m.get(x) ?? 0) + 1);
  return [...m].sort((a, b) => b[1] - a[1]).map(([k, n]) => `${n} ${n === 1 ? "officer" : "officers"} ${RULE_TEXT[k as keyof typeof RULE_TEXT].replace(/^is /, n === 1 ? "is " : "are ").replace(/^has /, n === 1 ? "has " : "have ").replace(/^does /, n === 1 ? "does " : "do ")}`).join("; ");
}

export type Step = { tool: string; args: unknown; result: Record<string, unknown> };

/** Run one tool call: unknown tools and invalid arguments come back as errors, never as an exception. */
export function runTool(name: string, args: unknown, cx: ToolContext): Step {
  const t = (TOOLS as Record<string, Tool<z.ZodTypeAny>>)[name];
  if (!t) return { tool: name, args, result: { error: `There is no tool called ${name.slice(0, 40)}.` } };
  const clean = args && typeof args === "object" ? Object.fromEntries(Object.entries(args).filter(([, v]) => v !== null && v !== "")) : {};
  const p = t.input.safeParse(clean);
  if (!p.success) return { tool: name, args, result: { error: `Those details do not fit: ${p.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("; ").slice(0, 300)}` } };
  return { tool: name, args: p.data, result: t.run(p.data as never, cx) };
}
export { OPEN_ALL };
