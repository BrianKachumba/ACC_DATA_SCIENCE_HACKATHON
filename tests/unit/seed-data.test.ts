import { describe, expect, it } from "vitest";
import { CASES, STAFF } from "@/scripts/seed-data";
import { COMPLAINT_CATEGORIES } from "@/lib/config/acc";
import { CASE_TYPES, KENYA_COUNTIES, UNKNOWN, questionsFor } from "@/lib/config/stages";
import { ConfirmedSummary } from "@/lib/ai/schemas";
import { allStrings, findBannedPhrases } from "@/lib/ai/safety";
import { findTransition } from "@/lib/workflow/status";

describe("Demo seed data is consistent with the app", () => {
  it("has a case at every stage and a complaint in every key status", () => {
    expect(new Set(CASES.map((c) => c.stage))).toEqual(new Set(["S1", "S2", "S3", "S4", "S5", "S6"]));
    const statuses = new Set(CASES.filter((c) => c.complaint).map((c) => c.complaint!.status));
    for (const s of ["submitted", "under_review", "info_requested", "resolved", "referred"]) expect(statuses).toContain(s);
  });

  it.each(CASES.map((c) => [c.key, c]))("%s: valid fields, answers and summary", (_k, c) => {
    expect(CASE_TYPES as readonly string[]).toContain(c.caseType);
    expect(KENYA_COUNTIES as readonly string[]).toContain(c.county);
    expect(ConfirmedSummary.safeParse(c.summary).success).toBe(true);
    const ids = new Set(questionsFor(c.stage).map((q) => q.id));
    for (const k of Object.keys(c.answers)) expect(ids, `unknown question id ${k}`).toContain(k);
    for (const q of questionsFor(c.stage).filter((q) => q.required && c.answers[q.id] === undefined && !c.complaint)) {
      throw new Error(`${c.key} misses required answer ${q.id}`);
    }
    for (const [k, v] of Object.entries(c.answers)) {
      const q = questionsFor(c.stage).find((x) => x.id === k)!;
      if (v === UNKNOWN || typeof v !== "string" || v.startsWith("@days:")) continue;
      if (q.type === "yesno") expect(["yes", "no"]).toContain(v);
      if (q.type === "yesnopartly") expect(["yes", "no", "partly"]).toContain(v);
      if (q.type === "select") expect(q.options).toContain(v);
    }
  });

  it("complaints reference real milestones, valid categories and allowed status paths", () => {
    const staff = new Set(STAFF.map((s) => s.key));
    for (const c of CASES.filter((x) => x.complaint)) {
      const k = c.complaint!;
      const refs = new Set(c.milestones.map((m) => m.ref));
      for (const r of k.share) expect(refs, `${c.key} shares unknown ${r}`).toContain(r);
      for (const e of k.chronology) if (e.ref) expect(k.share, `${c.key} chronology uses unshared ${e.ref}`).toContain(e.ref);
      expect(COMPLAINT_CATEGORIES).toContain(k.category);
      if (k.triage) {
        expect(COMPLAINT_CATEGORIES).toContain(k.triage.category);
        if (k.triage.overridden) expect(COMPLAINT_CATEGORIES).toContain(k.triage.overridden.to);
      }
      if (k.assignedTo) expect(staff).toContain(k.assignedTo);
      // Every recorded status change must be an allowed transition.
      for (const e of (k.events ?? []).filter((x) => x.type === "status_change")) {
        const p = e.payload as { from: string; to: string };
        const role = STAFF.find((s) => s.key === e.by)!.role;
        expect(findTransition(p.from, p.to, role), `${c.key}: ${p.from}->${p.to}`).toBeTruthy();
      }
    }
  });

  it("no seeded text accuses an advocate (same rule as AI output)", () => {
    const hits = CASES.flatMap((c) => allStrings([c.summary, c.complaint ?? {}]).flatMap(findBannedPhrases));
    expect(hits).toEqual([]);
  });

  it("all advocate LSK numbers are clearly fictional", () => {
    for (const c of CASES) if (c.advocate) expect(c.advocate.lsk.startsWith("DEMO/")).toBe(true);
  });
});
