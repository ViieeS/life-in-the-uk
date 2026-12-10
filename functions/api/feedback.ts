// Cloudflare Pages Function: POST /api/feedback {text} → a GitHub issue, for bugs and ideas sent from the Guide.
// Unlike /api/flag the text is free-form, so it is length-capped, and an exact repeat of an open issue (a double
// tap or a retry after a lost response) is dropped. Repeats match on the whole text: titles alone collide.
import { defang, githubClient, quote, refuse, type Env } from "../../server/github";

const TEXT_MAX = 2000;
const TITLE_MAX = 70;

export async function onRequestPost({ request, env }: { request: Request; env: Env }): Promise<Response> {
  const input = (await request.json().catch(() => null)) as { text?: unknown } | null;
  const text = typeof input?.text === "string" ? input.text.trim().slice(0, TEXT_MAX) : "";
  if (!text) return Response.json({ error: "text is required" }, { status: 400 });

  const firstLine = defang(text.split("\n")[0]);
  const title = `Feedback: ${firstLine.length > TITLE_MAX ? `${firstLine.slice(0, TITLE_MAX - 1)}…` : firstLine}`;

  const github = githubClient(env);
  const open = await github.openIssues();
  if (!open) return Response.json({ error: "GitHub unavailable" }, { status: 502 });
  const refused = refuse(request, open, new Date());
  if (refused) return refused;
  const body = quote(text);
  if (open.some((i) => i.body === body)) return Response.json({ ok: true });

  const res = await github.create(title, body);
  return res.ok ? Response.json({ ok: true }) : Response.json({ error: `GitHub ${res.status}` }, { status: 502 });
}
