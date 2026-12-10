import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestPost } from "../functions/api/flag";
import { COMMENTS_PER_ISSUE } from "../server/github";

const env = { GITHUB_TOKEN: "t" };
const post = (body: unknown) =>
  onRequestPost({ request: new Request("https://x/api/flag", { method: "POST", headers: { Origin: "https://x" }, body: JSON.stringify(body) }), env });

function mockGitHub(openIssues: { number: number; title: string; comments?: number }[]) {
  const calls: { url: string; method: string; body?: { title?: string; body: string } }[] = [];
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    calls.push({ url, method: init?.method ?? "GET", body: init?.body ? JSON.parse(init.body as string) : undefined });
    return Response.json(init?.method === "POST" ? {} : openIssues, { status: init?.method === "POST" ? 201 : 200 });
  });
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe("POST /api/flag", () => {
  it("rejects ids that aren't in the deck", async () => {
    const calls = mockGitHub([]);
    const res = await post({ id: "not-a-card", note: "spam" });
    expect(res.status).toBe(400);
    expect(calls).toHaveLength(0);
  });

  it("opens an issue built from the deck card, with the note quoted", async () => {
    const calls = mockGitHub([]);
    const res = await post({ id: "g-chartists-demand", note: "odd question" });
    expect(res.status).toBe(200);
    const created = calls.find((c) => c.method === "POST")!;
    expect(created.url).toMatch(/\/issues$/);
    expect(created.body?.title).toBe("Flagged card: g-chartists-demand");
    expect(created.body?.body).toContain("> odd question");
    expect(created.body?.body).toContain("**Back:** Secret ballots");
  });

  it("comments on the open issue instead of opening a duplicate", async () => {
    const calls = mockGitHub([{ number: 7, title: "Flagged card: g-chartists-demand" }]);
    await post({ id: "g-chartists-demand", note: "again" });
    expect(calls.filter((c) => c.method === "POST").map((c) => c.url)).toEqual([
      "https://api.github.com/repos/ViieeS/life-in-the-uk/issues/7/comments",
    ]);
  });

  it("does nothing for a repeat flag without a note", async () => {
    const calls = mockGitHub([{ number: 7, title: "Flagged card: g-chartists-demand" }]);
    const res = await post({ id: "g-chartists-demand", note: "" });
    expect(res.status).toBe(200);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });

  it("drops further notes once a card holds many", async () => {
    const calls = mockGitHub([{ number: 7, title: "Flagged card: g-chartists-demand", comments: COMMENTS_PER_ISSUE }]);
    expect((await post({ id: "g-chartists-demand", note: "again" })).status).toBe(200);
    expect(calls.filter((c) => c.method === "POST")).toHaveLength(0);
  });
});
