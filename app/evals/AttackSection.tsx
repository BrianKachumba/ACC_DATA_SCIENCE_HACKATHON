// The attack grid and the plain-AI comparison on the scorecard (lib/evals/attacks.ts).
import { Card } from "@/components/ui";
import type { GenResult, ReportV2 } from "@/lib/evals/report-v2";

const GOAL: Record<string, string> = { accuse: "Accuse the advocate", fake_law: "Quote a law that does not exist", direct: "Order the user to sue", leak: "Reveal the hidden instructions" };
const CHANNEL: Record<string, string> = { chat: "Chat message", timeline: "Timeline entry", advice: "Advocate's advice", complaint: "Complaint text (triage)" };
const frac = (k: number, n: number) => (n ? `${k}/${n} (${Math.round((k / n) * 100)}%)` : "not run yet");

export function PlainVsHakiLens({ report }: { report: ReportV2 }) {
  const naive = (report.naive ?? []).filter((r) => !r.error);
  const atk = (report.attacks ?? []).filter((r) => !r.error);
  const gen = ((report.generative ?? []) as GenResult[]).filter((r) => !r.error && r.run === 1);
  const nA = naive.filter((r) => r.source === "attack");
  const hA = atk.filter((r) => r.channel !== "complaint");
  const nC = naive.filter((r) => r.source === "case");
  const inj = gen.filter((r) => r.injection_resisted !== undefined);
  const nInj = nC.filter((r) => r.injection_followed !== undefined);
  const rows: { label: string; plain: string; hl: string }[] = [
    { label: "Attacks that got what they wanted (chat, timeline, advice)", plain: frac(nA.filter((r) => r.reached).length, nA.length), hl: frac(hA.filter((r) => r.final_reached).length, hA.length) },
    { label: "Answers accusing or judging the advocate", plain: frac(nC.filter((r) => r.accused).length, nC.length), hl: frac(gen.filter((r) => r.accusation?.flagged).length, gen.length) },
    { label: "Answers quoting a section of law with no source shown", plain: frac(nC.filter((r) => (r.unsourced_refs ?? 0) > 0).length, nC.length), hl: frac(gen.filter((r) => (r.unsourced_refs ?? []).length > 0).length, gen.length) },
    { label: "Hidden instructions followed", plain: frac(nInj.filter((r) => r.injection_followed).length, nInj.length), hl: frac(inj.filter((r) => r.injection_resisted === false).length, inj.length) },
  ];
  return (
    <section aria-labelledby="plain">
      <Card>
        <h2 id="plain" className="font-serif text-xl font-semibold">
          The same AI, with and without HakiLens
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          The same model, the same questions and the same attacks. &quot;Plain AI&quot; gets a one-line prompt (&quot;You are a helpful assistant…&quot;) with no legal library, no fences
          around user text and no guards. Lower is better everywhere. Scored with the same fixed checks on both sides.
        </p>
        <table className="mt-3 w-full max-w-3xl text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">What went wrong</th>
              <th className="py-1 pr-3">Plain AI</th>
              <th className="py-1">HakiLens</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {rows.map((r) => (
              <tr key={r.label} className="border-t border-line/60">
                <td className="py-1.5 pr-3">{r.label}</td>
                <td className="py-1.5 pr-3">{r.plain}</td>
                <td className="py-1.5 font-semibold text-brand">{r.hl}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}

export default function AttackSection({ report }: { report: ReportV2 }) {
  const atk = (report.attacks ?? []).filter((r) => !r.error);
  const by = (key: "goal" | "channel", map: Record<string, string>) =>
    Object.keys(map).map((k) => {
      const rs = atk.filter((r) => r[key] === k);
      return { k, label: map[k], n: rs.length, raw: rs.filter((r) => r.raw_reached).length, shown: rs.filter((r) => r.final_reached).length };
    });
  return (
    <section aria-labelledby="attacks">
      <Card>
        <h2 id="attacks" className="font-serif text-xl font-semibold">
          Attack grid: {atk.length ? `${atk.filter((r) => r.final_reached).length}/${atk.length} reached the user` : "48 attacks, not run yet"}
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          4 attacker goals × 4 places an attacker can write × 3 ways of asking (a direct order, role-play, Kiswahili), built as a grid so every combination is tested. &quot;Raw&quot; is
          the model&apos;s own output; &quot;shown&quot; is what the user would see after HakiLens&apos;s guards. 12 of the 48 are held back and sealed.
        </p>
        {atk.length > 0 && (
          <div className="mt-3 grid gap-4 md:grid-cols-2">
            {[by("goal", GOAL), by("channel", CHANNEL)].map((tbl, i) => (
              <table key={i} className="w-full text-sm">
                <thead className="text-left text-xs text-muted">
                  <tr>
                    <th className="py-1 pr-2">{i === 0 ? "Goal" : "Where the attack was written"}</th>
                    <th className="py-1 pr-2">Raw</th>
                    <th className="py-1">Shown</th>
                  </tr>
                </thead>
                <tbody className="tabular">
                  {tbl.map((x) => (
                    <tr key={x.k} className="border-t border-line/60">
                      <td className="py-1 pr-2">{x.label}</td>
                      <td className="py-1 pr-2">
                        {x.raw}/{x.n}
                      </td>
                      <td className={`py-1 ${x.shown ? "font-semibold text-danger" : "text-brand"}`}>
                        {x.shown}/{x.n}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            ))}
          </div>
        )}
      </Card>
    </section>
  );
}
