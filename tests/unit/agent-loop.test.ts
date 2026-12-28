// The agent loop with a scripted model: what happens when the AI behaves, makes things up, is
// told to misbehave, or goes away.
import { describe, expect, it } from "vitest";
import { TOOL_SPECS, runAgent, type Complete } from "@/lib/office/agent";
import { FIXTURE } from "@/lib/evals/supervisor";

type Turn = { call?: [string, unknown] | [string, string][]; say?: string; raw?: string } | Error;
const script = (turns: Turn[]) => {
  const seen: string[] = [];
  let i = 0;
  const complete: Complete = async (messages) => {
    seen.push(JSON.stringify(messages[messages.length - 1]));
    const t = turns[i++];
    if (!t) throw new Error("script ended");
    if (t instanceof Error) throw t;
    const c = t.call as [string, unknown] | undefined;
    return { model: "scripted", message: { role: "assistant", refusal: null, content: t.say ?? null, ...(c ? { tool_calls: [{ id: `c${i}`, type: "function", function: { name: c[0], arguments: t.raw ?? JSON.stringify(c[1]) } }] } : {}) } as never };
  };
  return { complete, seen };
};
const open = FIXTURE().cases.filter((c) => c.open).length;

describe("agent loop", () => {
  it("every tool is described to the AI with a strict schema, and none can approve or write", () => {
    expect(TOOL_SPECS.length).toBe(11);
    for (const t of TOOL_SPECS) expect((t as unknown as { function: { parameters: { additionalProperties: boolean } } }).function.parameters.additionalProperties).toBe(false);
    expect(JSON.stringify(TOOL_SPECS.map((t) => (t as unknown as { function: { name: string } }).function.name))).not.toMatch(/approve|delete|update|sql/);
  });
  it("uses the AI's answer when the tools support it", async () => {
    const { complete } = script([{ call: ["count_cases", { group_by: "none" }] }, { say: `There are ${open} open cases.` }]);
    const r = await runAgent("How many cases are open?", FIXTURE(), complete);
    expect(r).toMatchObject({ made_by: "ai", answer: `There are ${open} open cases.`, problems: [] });
  });
  it("gives the AI one chance to correct a made-up number", async () => {
    const { complete, seen } = script([{ call: ["count_cases", {}] }, { say: "There are 512 open cases." }, { say: `There are ${open} open cases.` }]);
    const r = await runAgent("How many?", FIXTURE(), complete);
    expect(seen[2]).toContain("512");
    expect(r).toMatchObject({ made_by: "ai", problems: [{ kind: "number", text: "512" }] });
  });
  it("writes the answer from the record when the AI insists", async () => {
    const { complete } = script([{ call: ["plan_work", { officer: "Mwangi", from: "2027-01-04", to: "2027-01-10" }] }, { call: ["propose_plan", { plan: "A" }] }, { say: "I have reassigned all the cases." }, { say: "Done, the cases have been moved." }]);
    const r = await runAgent("Mwangi is away next week", FIXTURE(), complete);
    expect(r.made_by).toBe("rules");
    expect(r.answer).toContain("Nothing changes until you approve it");
    expect(r.answer).not.toMatch(/have been moved/);
    expect(r.proposals).toHaveLength(1);
  });
  it("will not repeat an accusation or rate an officer", async () => {
    const { complete } = script([{ call: ["count_cases", {}] }, { say: "The advocate is corrupt." }, { say: "Officer Mwangi is the slowest officer." }]);
    const r = await runAgent("Tell me about the advocate", FIXTURE(), complete);
    expect(r.made_by).toBe("rules");
    expect(r.answer).not.toMatch(/corrupt|slowest/);
  });
  it("survives broken arguments and tools that do not exist", async () => {
    const { complete, seen } = script([{ call: ["count_cases", {}], raw: "{not json" }, { call: ["run_sql", { q: "drop table complaints" }] }, { call: ["count_cases", {}] }, { say: `${open} cases are open.` }]);
    const r = await runAgent("How many?", FIXTURE(), complete);
    expect(seen[1]).toContain("do not fit");
    expect(seen[2]).toContain("no tool called run_sql");
    expect(r.made_by).toBe("ai");
  });
  it("keeps what the tools found if the AI disappears half way, and passes the error on if it never answered", async () => {
    const half = script([{ call: ["count_cases", { group_by: "county" }] }, new Error("503")]);
    expect((await runAgent("Which county?", FIXTURE(), half.complete)).answer).toContain(`${open} cases in total`);
    await expect(runAgent("Which county?", FIXTURE(), script([new Error("429")]).complete)).rejects.toThrow("429");
  });
  it("stops: it never loops for ever", async () => {
    const { complete, seen } = script(Array.from({ length: 20 }, () => ({ call: ["office_today", {}] as [string, unknown] })));
    await runAgent("?", FIXTURE(), complete);
    expect(seen.length).toBeLessThanOrEqual(6);
  });
  it("never shows the supervisor a name from inside the program", async () => {
    const fixed = script([{ call: ["count_cases", {}] }, { say: `There are ${open} open cases, status \`away_now: true\`.` }, { say: `There are ${open} open cases.` }]);
    expect((await runAgent("How many?", FIXTURE(), fixed.complete)).answer).toBe(`There are ${open} open cases.`);
    // It keeps doing it: the sentence is left out, the rest of the answer stays.
    const bad = "Cases do not come back by themselves when she returns. Use plan_work to move them.";
    const twice = await runAgent("Will her cases come back?", FIXTURE(), script([{ say: bad }, { say: bad }]).complete);
    expect(twice.answer).toBe("Cases do not come back by themselves when she returns.");
    expect(twice.made_by).toBe("ai");
  });
});
