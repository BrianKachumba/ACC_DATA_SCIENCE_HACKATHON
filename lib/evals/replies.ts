// How well does the reply matcher (lib/staff/brief.ts) read an advocate's answer? Fictional
// replies with each allegation labelled by hand: agreed, disputed or not answered.
import { matchReply, REPLY_MODEL, type Stance } from "@/lib/staff/brief";
import { splitText } from "@/lib/staff/ledger";
import { cohensKappa, rate } from "./stats";

export type ReplyCase = { id: string; reply: string; claims: [string, Stance][] };
export function scoreReplies(cases: ReplyCase[], opts = REPLY_MODEL) {
  const rows = cases.flatMap((c) => {
    const m = matchReply(c.claims.map((x) => x[0]), splitText(c.reply), opts);
    return c.claims.map(([claim, gold], i) => ({ id: c.id, claim, gold, got: m[i].stance, sentence: m[i].sentence, score: Math.round(m[i].score * 100) / 100 }));
  });
  const counts = rows.reduce<Record<string, number>>((a, r) => ({ ...a, [r.gold]: (a[r.gold] ?? 0) + 1 }), {});
  const top = Math.max(0, ...Object.values(counts));
  return {
    rows,
    accuracy: rate(rows.filter((r) => r.gold === r.got).length, rows.length),
    kappa: cohensKappa(rows.map((r) => [r.gold, r.got]))?.kappa ?? null,
    majority: rate(top, rows.length),
    /** The mistake that matters most: telling an officer something was answered when it was not. */
    missedSilence: rate(rows.filter((r) => r.gold === "not_answered" && r.got !== "not_answered").length, rows.filter((r) => r.gold === "not_answered").length),
  };
}
