import { describe, expect, it, vi } from "vitest";
import { begin, current, opensPage, subscribe } from "@/lib/waiting";
import { api } from "@/lib/fetcher";

const plain = { button: 0, metaKey: false, ctrlKey: false, shiftKey: false, altKey: false };
const here = "https://hakilens.test/acc?tab=all";

describe("what the app is waiting for", () => {
  it("shows a page change before other work, and nothing once all of it is done", () => {
    const seen = vi.fn();
    const off = subscribe(seen);
    const save = begin({ kind: "work", label: "Saving" });
    const page = begin({ kind: "page" });
    const send = begin({ kind: "work", label: "Sending" });
    expect(current()).toEqual({ kind: "page" });
    page();
    page(); // finishing twice changes nothing
    expect(current()).toEqual({ kind: "work", label: "Sending" });
    send();
    expect(current()?.label).toBe("Saving");
    save();
    expect(current()).toBeNull();
    expect(seen).toHaveBeenCalledTimes(6);
    off();
  });

  it.each([
    ["another page", { href: "/acc/team" }, plain, true],
    ["the same page with other filters", { href: "/acc?tab=mine" }, plain, true],
    ["the page already open", { href: "/acc?tab=all" }, plain, false],
    ["a place on this page", { href: "/acc?tab=all#main" }, plain, false],
    ["a new tab", { href: "/acc/team", target: "_blank" }, plain, false],
    ["a click with Ctrl", { href: "/acc/team" }, { ...plain, ctrlKey: true }, false],
    ["a middle click", { href: "/acc/team" }, { ...plain, button: 1 }, false],
    ["another site", { href: "https://www.lsk.or.ke/" }, plain, false],
    ["an email address", { href: "mailto:acc@ag.go.ke" }, plain, false],
    ["a download", { href: "/file.pdf", download: "" }, plain, false],
  ])("%s", (_name, link, click, opens) => {
    expect(opensPage(link, click, here)).toBe(opens);
  });

  it("a request shows the logo until it ends, also when it fails; a quiet one never does", async () => {
    let answer: (r: Response) => void = () => {};
    vi.stubGlobal("fetch", vi.fn(() => new Promise<Response>((r) => (answer = r))));
    const ok = api("/x", { method: "POST", json: { a: 1 }, wait: "Sending" });
    expect(current()).toEqual({ kind: "work", label: "Sending" });
    answer(new Response('{"b":2}'));
    await expect(ok).resolves.toEqual({ b: 2 });
    expect(current()).toBeNull();

    const bad = api("/x");
    expect(current()).not.toBeNull();
    answer(new Response('{"error":"No"}', { status: 409 }));
    await expect(bad).rejects.toThrow("No");
    expect(current()).toBeNull();

    const quiet = api("/x", { wait: false });
    expect(current()).toBeNull();
    answer(new Response("{}"));
    await quiet;
    expect(fetch).toHaveBeenLastCalledWith("/x", expect.not.objectContaining({ wait: expect.anything() }));
    vi.unstubAllGlobals();
  });
});
