import { describe, expect, it } from "vitest";
import { originFromHeaders, publicBaseUrl } from "@/lib/site-url";

const live = "https://acc-data-science-hackathon.vercel.app";

describe("publicBaseUrl", () => {
  it("uses the configured address when it is a real one", () => {
    expect(publicBaseUrl(live, "https://hakilens.example.org/")).toBe("https://hakilens.example.org");
  });
  it("ignores a localhost setting when the app runs elsewhere", () => {
    expect(publicBaseUrl(live, "http://localhost:3000")).toBe(live);
    expect(publicBaseUrl(live, "http://127.0.0.1:3000")).toBe(live);
  });
  it("keeps localhost when the app really runs locally", () => {
    expect(publicBaseUrl("http://localhost:3000", "http://localhost:3000")).toBe("http://localhost:3000");
  });
  it("falls back to the request address when nothing is set", () => {
    expect(publicBaseUrl(`${live}/`, "")).toBe(live);
    expect(publicBaseUrl(live, undefined)).toBe(live);
  });
});

describe("originFromHeaders", () => {
  const h = (m: Record<string, string>) => ({ get: (k: string) => m[k] ?? null });
  it("reads the proxy headers", () => {
    expect(originFromHeaders(h({ "x-forwarded-host": "acc-data-science-hackathon.vercel.app", "x-forwarded-proto": "https" }))).toBe(live);
  });
  it("falls back to the host header", () => {
    expect(originFromHeaders(h({ host: "localhost:3000" }))).toBe("http://localhost:3000");
    expect(originFromHeaders(h({ host: "acc-data-science-hackathon.vercel.app" }))).toBe(live);
  });
});
