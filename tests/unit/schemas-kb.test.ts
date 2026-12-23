import { describe, expect, it } from "vitest";
import { AdviceCheckOutput, TriageOutput } from "@/lib/ai/schemas";
import { chunkBySection, parseKbFile } from "@/lib/kb/chunk";
import { isOverdue, dueDateFrom } from "@/lib/config/acc";

const advice = {
  meaning: "An adjournment moves the hearing to a later date.",
  short_term_effects: ["The case takes longer."],
  long_term_effects: ["Evidence can be prepared."],
  who_may_benefit: [{ party: "depends", reasoning: "It may depend on readiness." }],
  other_options: [
    { option: "Ask for a short date", advantages: ["Faster"], risks: ["Less time"], find_out: ["Is evidence ready?"] },
    { option: "Request a survey", advantages: ["Evidence"], risks: ["Cost"], find_out: ["Cost"] },
  ],
  questions_to_ask: ["a?", "b?", "c?"],
  looks_standard: true,
  confidence: "medium",
  missing_facts: ["Why the adjournment was requested"],
  citations: [{ source_id: "S1" }],
};

describe("AI output schemas", () => {
  it("accepts a valid advice check", () => expect(AdviceCheckOutput.safeParse(advice).success).toBe(true));
  it("rejects fewer than 2 options or 3 questions", () => {
    expect(AdviceCheckOutput.safeParse({ ...advice, other_options: [advice.other_options[0]] }).success).toBe(false);
    expect(AdviceCheckOutput.safeParse({ ...advice, questions_to_ask: ["a?"] }).success).toBe(false);
  });
  it("rejects certainty words for benefit party", () => {
    expect(AdviceCheckOutput.safeParse({ ...advice, who_may_benefit: [{ party: "your advocate", reasoning: "x" }] }).success).toBe(false);
  });
  it("triage category must come from the fixed list", () => {
    const t = { category: "Bribery", completeness_score: 70, urgency: "high", urgency_reason: "x", missing_items: [], relevant_provisions: [], rationale: "x", confidence: "low", missing_facts: [], citations: [] };
    expect(TriageOutput.safeParse(t).success).toBe(false);
    expect(TriageOutput.safeParse({ ...t, category: "Fees or overcharging" }).success).toBe(true);
  });
});

describe("Knowledge base chunking", () => {
  const file = `---\ntitle: Test Act (Cap. 1)\nsource_name: Test\ndoc_type: statute\nstatus: current\n---\n## s.1 Short title\nThis Act may be cited.\n\n## s.2 Long section\n${"Sentence here. ".repeat(400)}`;
  it("parses front matter and splits by section with labels", () => {
    const { meta, body } = parseKbFile(file);
    expect(meta.title).toBe("Test Act (Cap. 1)");
    const chunks = chunkBySection(meta.title, body);
    expect(chunks[0].section_label).toBe("Test Act s.1 Short title");
    expect(chunks.length).toBeGreaterThan(2);
    expect(chunks.every((c) => c.content.length <= 2200)).toBe(true);
  });
});

describe("Deadlines", () => {
  it("computes due date and overdue", () => {
    expect(dueDateFrom(new Date("2026-12-01T10:00:00Z"), 30)).toBe("2026-12-31");
    expect(isOverdue({ due_date: "2026-12-01", status: "under_review" }, new Date("2026-12-10"))).toBe(true);
    expect(isOverdue({ due_date: "2026-12-01", status: "resolved" }, new Date("2026-12-10"))).toBe(false);
  });
});

import { effectiveDueDate, pausedDaysSoFar } from "@/lib/config/acc";

describe("pausing the clock while information is requested", () => {
  const paused = { due_date: "2026-12-01", status: "info_requested", clock_paused_at: "2026-11-25T08:00:00Z" };
  it("counts the days paused so far", () => expect(pausedDaysSoFar(paused, new Date("2026-12-05T08:00:00Z"))).toBe(10));
  it("moves the due date on while paused, so the complaint is not overdue", () => {
    expect(effectiveDueDate(paused, new Date("2026-12-05T08:00:00Z"))).toBe("2026-12-11");
    expect(isOverdue(paused, new Date("2026-12-05T08:00:00Z"))).toBe(false);
  });
  it("runs normally once the complainant has replied", () =>
    expect(isOverdue({ due_date: "2026-12-01", status: "under_review", clock_paused_at: null }, new Date("2026-12-05T08:00:00Z"))).toBe(true));
});
