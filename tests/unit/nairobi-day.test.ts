import { describe, expect, it } from "vitest";
import { dueDateFrom, nairobiDay, readableDates } from "@/lib/config/acc";
import { buildLedger, type CaseFile } from "@/lib/staff/ledger";

describe("dates are Kenyan calendar days", () => {
  it("half past midnight in Nairobi is today, not yesterday", () => {
    expect(nairobiDay("2026-11-02T21:22:17.537Z")).toBe("2026-11-03");
    expect(nairobiDay("2026-11-02 21:22:17.537+00")).toBe("2026-11-03");
    expect(nairobiDay("2026-11-02T20:59:59Z")).toBe("2026-11-02");
    expect(nairobiDay("2026-11-02")).toBe("2026-11-02");
  });
  it("the due date counts from that day, as the database does", () => {
    expect(dueDateFrom(new Date("2026-11-02T21:22:17Z"), 30)).toBe("2026-12-03");
    expect(dueDateFrom(new Date("2026-11-02T10:00:00Z"), 30)).toBe("2026-12-02");
  });
  it("the facts on file use it too", () => {
    const file = { reference: "ACC-2026-000001", received: null, due: null, respondBy: null, pack: { chronology: [], issues_raised: [], documents_list: [], outcome_sought: "", missing_information: [] }, milestones: [], replies: [{ responder_name: "A", response_text: "We reject this.", submitted_at: "2026-12-28T21:30:00Z" }], events: [], documents: [], staff: [] } as unknown as CaseFile;
    expect(buildLedger(file).find((f) => f.who === "advocate")?.date).toBe("2026-12-29");
  });
  it("dates in sentences are shown in words", () => {
    expect(readableDates("Received ACC-2026-000023 on 2026-11-03.")).toBe("Received ACC-2026-000023 on 3 Nov 2026.");
    expect(readableDates("on 2026-13-45")).toBe("on 2026-13-45");
  });
});
