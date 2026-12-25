import { describe, expect, it } from "vitest";
import { supervisorWarnings, warningText } from "@/lib/warnings";

const row = (id: string, lsk: string | null, category: string, date: string, name = "Benson K. Omondi") => ({
  id,
  category,
  status: "submitted",
  submitted_at: `${date}T09:00:00Z`,
  received_at: `${date}T09:00:00Z`,
  structured_json: { advocate_details: { lsk_number: lsk, name } },
});
const today = new Date("2026-12-20T12:00:00Z");
const opts = { windowDays: 90, minComplaints: 3 };

describe("supervisor warnings", () => {
  it("warns on three complaints of one kind about one advocate within 90 days", () => {
    const w = supervisorWarnings(
      [row("a", "DEMO/2019/0457", "Handling of client money", "2026-10-01"), row("b", "DEMO/2019/0457", "Handling of client money", "2026-11-15"), row("c", "demo/2019/0457", "Handling of client money", "2026-12-10")],
      today,
      opts,
    );
    expect(w).toHaveLength(1);
    expect(w[0]).toMatchObject({ lsk: "DEMO/2019/0457", count: 3, first: "2026-10-01", last: "2026-12-10" });
    expect(warningText(w[0])).toBe("3 complaints received in the last 90 days about handling of client money name Benson K. Omondi (DEMO/2019/0457).");
  });
  it("lists the categories when they differ", () => {
    const w = supervisorWarnings(
      [row("a", "DEMO/2019/0457", "Fees or overcharging", "2026-11-01"), row("b", "DEMO/2019/0457", "Handling of client money", "2026-11-15"), row("c", "DEMO/2019/0457", "Fees or overcharging", "2026-12-10")],
      today,
      opts,
    );
    expect(warningText(w[0])).toBe("3 complaints received in the last 90 days name Benson K. Omondi (DEMO/2019/0457): 2 about fees or overcharging and 1 about handling of client money.");
  });
  it("ignores older complaints, drafts and missing or malformed LSK numbers", () => {
    const w = supervisorWarnings(
      [
        row("a", "DEMO/2019/0457", "Handling of client money", "2026-08-01"),
        row("b", "DEMO/2019/0457", "Handling of client money", "2026-11-15"),
        row("d", null, "Handling of client money", "2026-12-11"),
        row("e", "not a number", "Handling of client money", "2026-12-12"),
        { ...row("f", "DEMO/2019/0457", "Handling of client money", "2026-12-12"), status: "draft" },
      ],
      today,
      opts,
    );
    expect(w).toHaveLength(0);
  });
  it("never uses words that sound like a finding", () => {
    const w = supervisorWarnings([1, 2, 3].map((i) => row(`x${i}`, "DEMO/2019/0457", "Professional misconduct or negligence", `2026-12-0${i}`)), today, opts);
    expect(warningText(w[0])).not.toMatch(/guilty|found|proven|committed|dishonest/i);
  });
});

import { poissonTail, repeatTest } from "@/lib/warnings";

describe("repeat-complaint statistics", () => {
  it("computes Poisson upper tails", () => {
    expect(poissonTail(0, 2)).toBe(1);
    // P(X >= 1) = 1 - e^-lambda
    expect(poissonTail(1, 0.5)).toBeCloseTo(1 - Math.exp(-0.5), 12);
    // P(X >= 2) for lambda = 1: 1 - e^-1 (1 + 1)
    expect(poissonTail(2, 1)).toBeCloseTo(1 - 2 * Math.exp(-1), 12);
    // Tiny lambda: about lambda^k / k!
    expect(poissonTail(3, 0.001) / (1e-9 / 6)).toBeCloseTo(1, 2);
  });

  it("at the ACC's volume, 2 complaints about one advocate in a quarter is within chance but 3 is unusual", () => {
    // 147 complaints in a quarter spread over 20,000 practising advocates.
    expect(repeatTest(2, 147, 20000).unusual).toBe(false);
    expect(repeatTest(3, 147, 20000).unusual).toBe(true);
    expect(repeatTest(3, 147, 20000).adjustedP).toBeLessThan(0.01);
  });
});
