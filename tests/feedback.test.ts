import { afterEach, describe, expect, it, vi } from "vitest";
import { onRequestPost } from "../functions/api/feedback";
import { ISSUES_PER_HOUR } from "../server/github";

const env = { GITHUB_TOKEN: "t" };
const post = (body: unknown) =>
  onRequestPost({ request: new Request("https://x/api/feedback", { method: "POST", headers: { Origin: "https://x" }, body: JSON.stringify(body) }), env });

function mockGitHub(openIssues: { number: number; title: string; body: string | null; created_at?: string }[]) {
  const created: { title: string; body: string }[] = [];
  vi.stubGlobal("fetch", async (_url: string, init?: RequestInit) => {
    if (init?.method === "POST") created.push(JSON.parse(init.body as string));
    return Response.json(init?.method === "POST" ? {} : openIssues, { status: init?.method === "POST" ? 201 : 200 });
  });
  return created;
}

afterEach(() => vi.unstubAllGlobals());

describe("POST /api/feedback", () => {
  it("rejects empty text", async () => {
    const created = mockGitHub([]);
    expect((await post({})).status).toBe(400);
    expect((await post({ text: "   " })).status).toBe(400);
    expect(created).toHaveLength(0);
  });

  it("opens an issue titled by the first line, with the text quoted", async () => {
    const created = mockGitHub([]);
    const res = await post({ text: "Dark mode toggle\nIt would help at night" });
    expect(res.status).toBe(200);
    expect(created).toEqual([
      { title: "Feedback: Dark mode toggle", body: "> Dark mode toggle\n> It would help at night" },
    ]);
  });

  it("drops an exact repeat of an open issue (a double tap)", async () => {
    const created = mockGitHub([{ number: 9, title: "Feedback: Timer stops", body: "> Timer stops" }]);
    expect((await post({ text: "Timer stops" })).status).toBe(200);
    expect(created).toHaveLength(0);
  });

  it("keeps a different report whose first line matches an open issue", async () => {
    const created = mockGitHub([{ number: 9, title: "Feedback: Feedback", body: "> Feedback\n> Timeline crashes" }]);
    await post({ text: "Feedback\nPlease add larger text" });
    expect(created.map((c) => c.body)).toEqual(["> Feedback\n> Please add larger text"]);
  });

  it("refuses a post from another site", async () => {
    const created = mockGitHub([]);
    const res = await onRequestPost({
      request: new Request("https://x/api/feedback", { method: "POST", headers: { Origin: "https://spam.example" }, body: JSON.stringify({ text: "hi" }) }),
      env,
    });
    expect(res.status).toBe(403);
    expect(created).toHaveLength(0);
  });

  it("waits once the hourly cap of new issues is reached", async () => {
    const now = new Date().toISOString();
    const created = mockGitHub(Array.from({ length: ISSUES_PER_HOUR }, (_, i) => ({ number: i, title: `Feedback: ${i}`, body: null, created_at: now })));
    expect((await post({ text: "one more" })).status).toBe(429);
    expect(created).toHaveLength(0);
  });

  it("cuts links and breaks @mentions in the public text", async () => {
    const created = mockGitHub([]);
    await post({ text: "Buy at https://spam.example/x and www.spam.example, cc @someone" });
    expect(created[0].body).toBe("> Buy at [link removed] and [link removed] cc @\u200bsomeone");
    expect(created[0].title).toBe("Feedback: Buy at [link removed] and [link removed] cc @\u200bsomeone");
  });
});
