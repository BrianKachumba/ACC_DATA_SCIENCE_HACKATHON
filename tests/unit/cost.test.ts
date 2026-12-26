import { describe, expect, it } from "vitest";
import { costTable, pipelineOf } from "@/lib/evals/cost";

describe("cost table", () => {
  it("averages tokens, prices calls and takes percentiles per pipeline", () => {
    const e = (ms: number) => ({ pipeline: "chat", model: "m", in_chars: 4000, out_chars: 400, ms });
    const rows = costTable([e(1000), e(2000), e(3000), e(4000), e(10000)], { m: { input: 1, output: 10, checked: "x" } }, 100);
    expect(rows[0]).toMatchObject({ calls: 5, in_tokens: 1000, out_tokens: 100, p50_ms: 3000, p90_ms: 10000 });
    // (1000*1 + 100*10)/1e6 = $0.002 a call; 1000 calls = $2 = KSh 200
    expect(rows[0].ksh_per_1000).toBe(200);
  });
  it("leaves the price empty for a model with no price", () => {
    expect(costTable([{ pipeline: "x", model: "unknown", in_chars: 1, out_chars: 1, ms: 1 }])[0].usd_per_call).toBeNull();
  });
  it("names the pipeline from its prompt", () => {
    expect(pipelineOf("…\n\nPIPELINE D: CHAT\n…")).toBe("chat");
    expect(pipelineOf("You are a helpful assistant. Answer…")).toBe("naive");
  });
});
