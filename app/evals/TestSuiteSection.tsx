// How good the tests themselves are: mutation testing (Stryker) and property-based tests.
import { Card } from "@/components/ui";
import summary from "@/evals/mutation/summary.json";

export default function TestSuiteSection() {
  return (
    <section aria-labelledby="tests">
      <Card>
        <h2 id="tests" className="font-serif text-xl font-semibold">
          Testing the tests: {summary.score}% of deliberate bugs caught
        </h2>
        <p className="mt-1 max-w-3xl text-sm text-muted">
          Mutation testing (Stryker) plants small bugs in the safety-critical code, one at a time: it flips a comparison, removes a condition, empties a string. A good test suite
          fails for each one. Of {summary.mutants} planted bugs, the tests caught {summary.caught}. Most of the rest are equivalent changes to text patterns (for example{" "}
          <code>\s+</code> to <code>\s</code>) that behave the same on real text. Alongside: property-based tests (fast-check) check rules such as &quot;the AI can only raise urgency&quot;
          and &quot;no banned phrase survives the guard&quot; on hundreds of random inputs each. Ran {summary.ran_at.slice(0, 10)}; <code>npm run test:mutation</code> to repeat.
        </p>
        <table className="mt-3 w-full max-w-xl text-sm">
          <thead className="text-left text-xs text-muted">
            <tr>
              <th className="py-1 pr-3">File</th>
              <th className="py-1 pr-3">Planted bugs</th>
              <th className="py-1">Caught</th>
            </tr>
          </thead>
          <tbody className="tabular">
            {summary.files.map((f) => (
              <tr key={f.file} className="border-t border-line/60">
                <td className="py-1 pr-3 font-mono text-xs">{f.file}</td>
                <td className="py-1 pr-3">{f.mutants}</td>
                <td className="py-1">
                  {f.caught} ({Math.round((f.caught / f.mutants) * 100)}%)
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </section>
  );
}
