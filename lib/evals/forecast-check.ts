// Can the deadline forecast be trusted? Weather-forecast check: when it says 70%, does it happen
// about 70% of the time? Made-up offices are played forward once ("what really happened") and
// compared with a forecast made beforehand. It is then repeated with the assumptions wrong on
// purpose (cases really take 40% longer than assumed), because at the ACC they will be wrong at first.
import { forecast } from "@/lib/office/forecast";
import { makeOffice } from "./office-fixture";

export function forecastCheck(offices = 60, workFactor = 1) {
  const pts: { p: number; late: number }[] = [];
  for (let k = 1; k <= offices; k++) {
    const st = makeOffice(1000 + k, { cases: 55 });
    const open = st.cases.filter((c) => c.open);
    const f = forecast(st.staff, open, st.today, { days: 60, runs: 200, seed: k });
    const truth = forecast(st.staff, open, st.today, { days: 60, runs: 1, seed: 50_000 + k, assume: { hoursPerCase: 4 * workFactor } });
    const real = new Map(truth.risk.map((r) => [r.caseId, r.pLate]));
    for (const r of f.risk) pts.push({ p: r.pLate, late: real.get(r.caseId)! });
  }
  const mean = pts.reduce((a, x) => a + x.late, 0) / pts.length;
  const brier = pts.reduce((a, x) => a + (x.p - x.late) ** 2, 0) / pts.length;
  const base = pts.reduce((a, x) => a + (mean - x.late) ** 2, 0) / pts.length;
  const bins = [[0, 0.1], [0.1, 0.3], [0.3, 0.6], [0.6, 0.9], [0.9, 1.01]].map(([lo, hi]) => {
    const b = pts.filter((x) => x.p >= lo && x.p < hi);
    return { from: lo, to: Math.min(1, hi), n: b.length, said: b.length ? b.reduce((a, x) => a + x.p, 0) / b.length : null, happened: b.length ? b.reduce((a, x) => a + x.late, 0) / b.length : null };
  });
  return { offices, cases: pts.length, workFactor, lateShare: mean, brier, baseline: base, skill: 1 - brier / base, bins };
}
