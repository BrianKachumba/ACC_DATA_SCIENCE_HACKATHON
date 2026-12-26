// Cost and latency per AI decision, from the evaluation runs.
import { Card } from "@/components/ui";
import { KSH_PER_USD, PRICES, type CostRow } from "@/lib/evals/cost";

const sec = (ms: number | null) => (ms == null ? "–" : `${(ms / 1000).toFixed(1)} s`);

export default function CostSection({ rows }: { rows: CostRow[] | null | undefined }) {
  const app = (rows ?? []).filter((r) => r.pipeline !== "judge" && r.pipeline !== "naive");
  return (
    <section aria-labelledby="cost">
      <Card>
        <h2 id="cost" className="font-serif text-xl font-semibold">
          What each AI decision costs and how long it takes
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Measured on the evaluation runs. On the free tier HakiLens costs KSh 0. The last column shows what 1,000 of the same calls would cost on the paid tier, at list prices
          checked {Object.values(PRICES)[0]?.checked} and KSh {KSH_PER_USD} to the dollar (both set in <code>lib/evals/cost.ts</code>). Tokens are estimated as characters ÷ 4.
          p90 means 9 in 10 answers came faster than this.
        </p>
        {app.length === 0 ? (
          <p className="mt-3 text-sm text-muted">Not measured yet: this fills in when the AI evaluation is run.</p>
        ) : (
          <table className="mt-3 w-full max-w-3xl text-sm">
            <thead className="text-left text-xs text-muted">
              <tr>
                <th className="py-1 pr-3">Step</th>
                <th className="py-1 pr-3">Calls measured</th>
                <th className="py-1 pr-3">Tokens in / out</th>
                <th className="py-1 pr-3">Typical (p50)</th>
                <th className="py-1 pr-3">Slow (p90)</th>
                <th className="py-1">KSh per 1,000 (paid tier)</th>
              </tr>
            </thead>
            <tbody className="tabular">
              {app.map((r) => (
                <tr key={r.pipeline} className="border-t border-line/60">
                  <td className="py-1.5 pr-3">{r.label}</td>
                  <td className="py-1.5 pr-3">{r.calls}</td>
                  <td className="py-1.5 pr-3">
                    {r.in_tokens.toLocaleString()} / {r.out_tokens.toLocaleString()}
                  </td>
                  <td className="py-1.5 pr-3">{sec(r.p50_ms)}</td>
                  <td className="py-1.5 pr-3">{sec(r.p90_ms)}</td>
                  <td className="py-1.5">{r.ksh_per_1000 == null ? "price not set" : `KSh ${r.ksh_per_1000.toLocaleString()}`}</td>
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </Card>
    </section>
  );
}
