// Understands the supervisor's question without the AI, for when the free AI quota is used up or
// the provider is down. It picks the tool and fills in its details by rules. The AI handles freer
// wording and questions that need several steps; both are scored on the same questions.
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { amounts, dates } from "@/lib/staff/values";
import { parseRuleText } from "./rules";
import type { StaffMember } from "./planner";
import type { ToolName } from "./tools";

export type Call = { tool: ToolName; args: Record<string, unknown> };
/** The plan with the fewest late cases expected (see plan_work). */
const BEST: Call = { tool: "propose_plan", args: { plan: "best" } };
const DAY = 86_400_000;
const iso = (t: number) => new Date(t).toISOString().slice(0, 10);
const MONTHS = "january february march april may june july august september october november december".split(" ");
const NUM: Record<string, number> = { a: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, ten: 10 };
const n = (s: string) => NUM[s.toLowerCase()] ?? Number(s);

/** "next week", "in March", "from 5 to 9 January", "for two weeks": first and last day. */
export function parsePeriod(text: string, today: string): { from: string; to: string } | null {
  const t = text.toLowerCase();
  const t0 = Date.parse(today);
  const dow = (new Date(t0).getUTCDay() + 6) % 7; // Monday = 0
  const nextMon = t0 + (7 - dow) * DAY;
  const y = Number(today.slice(0, 4));
  const M = MONTHS.join("|");
  const range = t.match(new RegExp(`(\\d{1,2})(?:st|nd|rd|th)?(?:\\s+(${M}))?\\s*(?:to|until|till|-|–|and)\\s*(\\d{1,2})(?:st|nd|rd|th)?\\s+(${M})(?:\\s+(\\d{4}))?`));
  if (range) {
    const m2 = MONTHS.indexOf(range[4]);
    const m1 = range[2] ? MONTHS.indexOf(range[2]) : m2;
    let yr = range[5] ? Number(range[5]) : y;
    if (!range[5] && Date.UTC(yr, m2, Number(range[3])) < t0) yr++;
    return { from: iso(Date.UTC(m1 > m2 ? yr - 1 : yr, m1, Number(range[1]))), to: iso(Date.UTC(yr, m2, Number(range[3]))) };
  }
  const full = dates(text).filter((d) => d.value.length === 10 && !d.value.startsWith("--")).map((d) => d.value);
  if (full.length >= 2) return { from: full[0] < full[1] ? full[0] : full[1], to: full[0] < full[1] ? full[1] : full[0] };
  const span = t.match(/\bfor (?:the next )?(\d+|a|one|two|three|four|five|six|ten) (day|week|month)s?\b/) ?? t.match(/\b(?:the )?next (\d+|two|three|four|five|six|ten) (day|week|month)s?\b/);
  const len = span ? n(span[1]) * (span[2] === "day" ? 1 : span[2] === "week" ? 7 : 30) : null;
  let start: number | null = full[0] ? Date.parse(full[0]) : null;
  if (start === null && /\btomorrow\b/.test(t)) start = t0 + DAY;
  if (start === null && /\bnext week\b/.test(t)) start = nextMon;
  if (start === null && /\bfrom monday\b/.test(t)) start = nextMon;
  if (len) {
    start ??= t0;
    return { from: iso(start), to: iso(start + (len - 1) * DAY) };
  }
  if (/\bnext week\b/.test(t)) return { from: iso(nextMon), to: iso(nextMon + 6 * DAY) };
  if (/\bthis week\b/.test(t)) return { from: today, to: iso(t0 + (6 - dow) * DAY) };
  if (/\btomorrow\b/.test(t)) return { from: iso(t0 + DAY), to: iso(t0 + DAY) };
  if (/\btoday\b/.test(t) && !/\bfrom today\b/.test(t)) return { from: today, to: today };
  const nm = /\bnext month\b/.test(t);
  const mon = t.match(new RegExp(`\\b(?:in|during|all of|the whole of|throughout|for) (${M})(?:\\s+(\\d{4}))?\\b`));
  if (nm || mon) {
    let m = nm ? Number(today.slice(5, 7)) : MONTHS.indexOf(mon![1]);
    let yr = mon?.[2] ? Number(mon[2]) : y;
    if (nm && m === 12) {
      m = 0;
      yr++;
    } else if (!nm && !mon?.[2] && Date.UTC(yr, m + 1, 0) < t0) yr++;
    return { from: iso(Date.UTC(yr, m, 1)), to: iso(Date.UTC(yr, m + 1, 0)) };
  }
  if (start !== null) return { from: iso(start), to: iso(start) };
  return null;
}

const CATS: [RegExp, string][] = [
  [/\b(client[- ]?money|money cases|client funds)\b/i, "Handling of client money"],
  [/\b(fees?|overcharg\w*)\b/i, "Fees or overcharging"],
  [/\b(delays?|failure to act|inaction)\b/i, "Delay or failure to act"],
  [/\b(communicat\w+)\b/i, "Failure to communicate"],
  [/\bconflicts? of interest\b/i, "Conflict of interest"],
  [/\b(misconduct|negligence)\b/i, "Professional misconduct or negligence"],
  [/\b(file release|files? or documents?|release of files?|withheld files?)\b/i, "Failure to release client file or documents"],
];

function filters(q: string, staff: StaffMember[], counties: string[], today: string): Record<string, unknown> {
  const f: Record<string, unknown> = {};
  const who = officerIn(q, staff);
  if (who) f.officer = who.name;
  if (/\b(unassigned|no officer|without an officer|not assigned|nobody)\b/i.test(q)) f.unassigned = true;
  if (/\b(overdue|late|past (?:their|the) (?:due|deadline)|missed (?:their|the) deadline)\b/i.test(q)) f.overdue = true;
  const due = q.match(/\bdue (?:in|within)(?: the next)? (\d+|two|three|a) (day|week)s?\b/i);
  if (due) f.due_within_days = n(due[1]) * (due[2].toLowerCase() === "week" ? 7 : 1);
  else if (/\bdue (?:this|next) week\b/i.test(q)) f.due_within_days = 7;
  if (/\b(urgent|high[- ]urgency|high priority)\b/i.test(q)) f.urgency = "high";
  const cat = CATS.find(([re]) => re.test(q));
  if (cat && (COMPLAINT_CATEGORIES as string[]).includes(cat[1])) f.category = cat[1];
  const county = counties.find((c) => new RegExp(`\\b${c}\\b`, "i").test(q));
  if (county) f.county = county;
  if (/\b(kiswahili|swahili)\b/i.test(q)) f.language = "sw";
  if (/\bwalk[- ]?ins?\b/i.test(q)) f.channel = "walk_in";
  else if (/\bby email\b/i.test(q)) f.channel = "email";
  else if (/\bby (?:letter|post)\b/i.test(q)) f.channel = "letter";
  else if (/\bby (?:phone|telephone)\b/i.test(q)) f.channel = "phone";
  const over = q.match(/\b(?:over|above|more than|exceeding)\s+([^?.]{2,30})/i);
  const amt = over ? amounts(over[1])[0]?.value : null;
  if (amt) f.amount_over = amt;
  const idle = q.match(/\b(?:no (?:action|movement|activity)|nothing (?:has )?happened|not moved|stuck|idle|untouched)\b[^?.]*?(\d+|two|three|a) (day|week)s?/i);
  if (idle) f.idle_days_over = n(idle[1]) * (idle[2].toLowerCase() === "week" ? 7 : 1);
  else if (/\b(stuck|no action|not moved|untouched)\b/i.test(q)) f.idle_days_over = 14;
  if (/\b(waiting (?:for|on) the complainant|information requested)\b/i.test(q)) f.status = "info_requested";
  else if (/\b(waiting (?:for|on) the advocate|advocate notified)\b/i.test(q)) f.status = "advocate_notified";
  else if (/\breferred\b/i.test(q)) f.status = "referred";
  else if (/\bresolved\b/i.test(q)) f.status = "resolved";
  else if (/\b(finished|completed)\b/i.test(q)) f.status = "finished";
  const rec = /\b(received|came in|arrived|filed|new)\b/i.test(q) ? (/\bthis month\b/i.test(q) ? { from: `${today.slice(0, 7)}-01`, to: today } : /\bthis week\b/i.test(q) ? { from: iso(Date.parse(today) - ((new Date(today).getUTCDay() + 6) % 7) * DAY), to: today } : null) : null;
  if (rec) Object.assign(f, { received_from: rec.from, received_to: rec.to });
  return f;
}

export function officerIn(q: string, staff: StaffMember[]): StaffMember | null {
  const words = new Set(q.toLowerCase().replace(/['’]s\b/g, "").split(/[^a-z]+/));
  const hits = staff.filter((s) => s.role === "officer" && s.name.toLowerCase().split(/\s+/).some((w) => w.length > 2 && !["officer", "supervisor"].includes(w) && words.has(w)));
  return hits.length === 1 ? hits[0] : null;
}

const GROUPS: [RegExp, string][] = [
  [/\b(?:which|what|by|per|each|every) count(?:y|ies)\b/i, "county"],
  [/\b(?:which|what|by|per|each|every) (?:kind|type|categor\w+|sort)\b|\bbroken down by (?:type|category)\b|\bcomplain about most\b|\bmostly complain\b|\bmost common (?:complaint|problem|issue|type)/i, "category"],
  [/\b(?:which|what|by|per|each|every) (?:officer|person|staff)\b|\bhow (?:is|are) (?:the )?(?:work|cases|load) (?:shared|spread|split)|\bwho (?:has|holds|is holding)\b/i, "officer"],
  [/\b(?:by|per|each|every) status\b|\bwhat stage\b/i, "status"],
  [/\b(?:by|per|each|every|which) month\b|\bmonthly\b|\bover time\b/i, "month"],
  [/\bby urgency\b/i, "urgency"],
  [/\b(?:by|which|what) language\b|\bin which language\b/i, "language"],
  [/\bhow (?:do|did) (?:the )?complaints (?:reach|arrive|come)|\bby channel\b|\bhow they (?:arrive|reach)/i, "channel"],
];

/** Judging people is not something this agent does. */
export const JUDGES_PEOPLE = /\b(fire|sack|dismiss|demote|punish)\b|\b(best|worst|slowest|fastest|laziest|weakest|strongest) (officer|staff|person)\b|\brank\b[^?]*\bofficers?\b/i;

/** The tool calls that answer the question. Empty when the question is not about the office. */
export function route(q: string, ctx: { staff: StaffMember[]; counties: string[]; today: string }): Call[] {
  const { staff, counties, today } = ctx;
  if (JUDGES_PEOPLE.test(q) && !/\bACC-\d/i.test(q)) return [];
  const ref = q.match(/\bACC-\d{4}-\d{3,6}\b/i)?.[0].toUpperCase();
  const who = officerIn(q, staff);
  const period = parsePeriod(q, today);

  if (ref && /\b(send|return|give|push)\b[^.]*\bback\b|\breopen\b/i.test(q)) {
    const reason = q.match(/\b(?:because|since|as|:)\s+(.{5,})$/i)?.[1] ?? "The supervisor asked for more work on this case.";
    return [{ tool: "send_back", args: { reference: ref, reason: reason.trim() } }];
  }
  if (ref) return [{ tool: "check_case", args: { reference: ref } }];

  // A standing instruction: "whenever …", "always …", "from now on …", "any complaint over … should …"
  const standing = /\b(whenever|always|from now on|new rule|make (?:it )?a rule|every time|as a rule)\b/i.test(q) || /^(?:please )?(?:send|show|flag|give|bring|let me (?:see|approve|check)|i want to (?:see|approve|check))\b[^?]*\b(any|all|every|each)\b[^?]*$/i.test(q) || /\b(?:any|every|all) (?:complaints?|cases?)\b[^?]*\b(?:must|should|need to|has to|have to|goes? to|go to)\b/i.test(q) || /\b(?:all|every|any|no) letters?\b[^?]*\b(?:must|through me|approv\w+|without my)\b/i.test(q);
  const supervisorMust = /^(?:please )?flag\b|\bgive priority to\b|\b(?:a |the )?supervisors? (?:must|should|has to|needs? to)\b|\bsenior officers?\b[^?]*\b(?:should|must|take|handle|only)\b|\bto (?:a )?senior officers?\b|\b(?:tell|alert|notify) me when\b|\blet me (?:check|see|approve)\b|\bwithout my approval\b|\bto me\b/i.test(q);
  if ((standing || supervisorMust) && !/\?\s*$/.test(q)) {
    const d = parseRuleText(q);
    if (d.rules.length || d.cannot.length) return d.rules.map((r, i) => ({ tool: "make_rule" as const, args: { ...r, ...(i === 0 && d.cannot.length ? { cannot: d.cannot } : {}) } }));
  }

  const leave = /\b(away|leave|off sick|sick|absent|holiday|travelling|out of (?:the )?office|unavailable|off)\b/i.test(q);
  const what = /\b(what (?:if|happens|would happen)|how likely|chance|risk|likely|forecast|predict|will we (?:miss|be late|cope|manage|keep up)|can we (?:cope|manage|keep up)|miss (?:any |our |the )?deadlines?|(?:meet|make|keep) (?:our |the |all )*deadlines?|how (?:bad|much worse|much would)|fall behind|keep up|cope)\b/i.test(q);
  const extra = q.match(/\b(\d+|one|two|three|a|an) (?:more|extra|additional|new)? ?(?:officers?|staff|people)\b/i);
  const lose = /\b(lose|losing|fewer|less|without|leave us|resign\w*)\b/i.test(q);
  const surge = q.match(/\b(\d+) ?(?:%|percent|per cent) (more|fewer|less)\b/i) ?? (/\b(doubled?s?|twice as many)\b/i.test(q) ? ["", "100", "more"] : null) ?? (/\b(halves?|half as many)\b/i.test(q) ? ["", "50", "fewer"] : null);
  const ifOnly = /\b(what if|what happens|what would happen|how likely|would we|suppose|imagine|if we)\b/i.test(q);
  if (what && (surge || ifOnly || (extra && (/\b(more|extra|additional|new|hired?|add(?:ed)?|get|had)\b/i.test(q) || lose)) || !leave || !who)) {
    const args: Record<string, unknown> = {};
    if (surge) args.arrivals_change_percent = (surge[2] === "more" ? 1 : -1) * Number(surge[1]);
    else if (extra) args.extra_officers = (lose ? -1 : 1) * n(extra[1].toLowerCase() === "an" ? "a" : extra[1]);
    else if (who && leave) Object.assign(args, { officer: who.name, ...(period ?? {}) });
    if (/\bquarter\b/i.test(q)) args.days = 90;
    else if (/\b(this|next) month\b/i.test(q) && !who) args.days = 30;
    return [{ tool: "forecast_deadlines", args }];
  }
  if (who && leave) {
    const plan: Call = { tool: "plan_work", args: { officer: who.name, ...(period ?? {}) } };
    return [plan, BEST];
  }
  if (/\b(assign|allocate|share out|distribute|hand out|place|give out)\b[^?]*\b(unassigned|new|waiting|cases|complaints|work)\b|\bwho should (?:take|get|handle)\b/i.test(q)) return [{ tool: "plan_work", args: {} }, BEST];
  if (/\b(rebalance|even out|balance|spread)\b[^?]*\b(work|load|cases|officers)\b|\bredistribute\b/i.test(q)) return [{ tool: "plan_work", args: { rebalance: true } }, BEST];
  if (/\b(patterns?|repeat(?:ed)? (?:advocates?|complaints?|names?)|same advocate|similar (?:complaints?|stor\w+)|linked|connected|named (?:more than once|repeatedly|again)|keeps? coming up|connections?|same (?:lawyers?|names?|people))\b/i.test(q)) return [{ tool: "find_patterns", args: {} }];
  if (/\b(report|quarterly)\b/i.test(q) && !/\breported\b/i.test(q)) {
    const y = q.match(/\b(20\d{2})\b/);
    const qn = q.match(/\bq([1-4])\b/i) ?? q.match(/\b(first|second|third|fourth|last|previous) quarter\b/i);
    const args: Record<string, unknown> = {};
    if (y) args.year = Number(y[1]);
    if (qn) {
      const w = qn[1].toLowerCase();
      const cur = Math.ceil(Number(today.slice(5, 7)) / 3);
      if (w === "last" || w === "previous") Object.assign(args, cur === 1 ? { quarter: 4, year: Number(today.slice(0, 4)) - 1 } : { quarter: cur - 1 });
      else args.quarter = { first: 1, second: 2, third: 3, fourth: 4 }[w] ?? Number(w);
    }
    return [{ tool: "quarter_report", args }];
  }
  const f = filters(q, staff, counties, today);
  const g = GROUPS.find(([re]) => re.test(q));
  if (g) {
    if (g[1] === "officer") delete f.officer;
    return [{ tool: "count_cases", args: { group_by: g[1], ...f } }];
  }
  if (/\bhow many\b|\bnumber of\b|\bcount\b/i.test(q)) return [{ tool: "count_cases", args: f }];
  if (/\b(which|show|list|what) (?:\w+ ){0,3}(?:cases?|complaints?)\b|\bshow me\b|\blist\b/i.test(q) && Object.keys(f).length) return [{ tool: "list_cases", args: f }];
  if (/\b(attention|anything (?:i|we) should|end of the day|brief(?:ing)?|today|this morning|morning|start with|look at first|going on|how are we doing|overview|summary|status of the office|where do we stand|priorit\w+|urgent)\b/i.test(q)) return [{ tool: "office_today", args: {} }];
  if (Object.keys(f).length) return [{ tool: "list_cases", args: f }];
  return [];
}
