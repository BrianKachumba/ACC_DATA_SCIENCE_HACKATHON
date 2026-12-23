// Keeps the database rules (migration 0006) in step with the app's own rules.
import { describe, expect, it } from "vitest";
import { readFileSync } from "fs";
import { TRANSITIONS } from "@/lib/workflow/status";
import { ACC_CONFIG } from "@/lib/config/acc";
import { buildSetupSql } from "../../scripts/build-setup-sql";

const sql = readFileSync("supabase/migrations/0006_access_rules_and_intake.sql", "utf8");

function sqlPairs(block: string): string[] {
  return [...block.matchAll(/\('(\w+)', '(\w+)'\)/g)].map((m) => `${m[1]}->${m[2]}`);
}

describe("database status workflow matches lib/workflow/status.ts", () => {
  const fn = sql.slice(sql.indexOf("function public.complaint_transition_allowed"), sql.indexOf("-- ---------- One guard"));
  const [staffBlock, supervisorBlock] = fn.split(") and p_role in ('officer', 'supervisor')");

  it("officer and supervisor moves are the same in both places", () => {
    const ts = TRANSITIONS.filter((t) => t.who.includes("officer")).map((t) => `${t.from}->${t.to}`).sort();
    expect(sqlPairs(staffBlock).sort()).toEqual(ts);
  });

  it("supervisor-only moves are the same in both places", () => {
    const ts = TRANSITIONS.filter((t) => t.who.includes("supervisor") && !t.who.includes("officer")).map((t) => `${t.from}->${t.to}`).sort();
    expect(sqlPairs(supervisorBlock).sort()).toEqual(ts);
  });
});

describe("database settings match config/acc.json", () => {
  it("pause clock while information is requested", () => {
    const m0007 = readFileSync("supabase/migrations/0007_pause_clock.sql", "utf8");
    const m = m0007.match(/function public\.acc_pause_clock\(\) returns boolean\s+language sql immutable as \$\$ select (true|false) \$\$/);
    expect(m?.[1] === "true").toBe(ACC_CONFIG.pauseClockWhileInfoRequested);
  });
  it("due days", () => {
    const m = sql.match(/function public\.acc_due_days\(\) returns int\s+language sql immutable as \$\$ select (\d+) \$\$/);
    expect(Number(m?.[1])).toBe(ACC_CONFIG.complaintDueDays);
  });
});

describe("supabase/setup.sql", () => {
  it("is every migration joined in order (run npm run db:setup-file if this fails)", () => {
    expect(readFileSync("supabase/setup.sql", "utf8")).toBe(buildSetupSql());
  });
});
