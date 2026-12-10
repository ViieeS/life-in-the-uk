// Cloudflare Pages Function: POST /api/flag {id, note?} → a GitHub issue, so people without a GitHub account
// can report a wrong card. The token lives in the Pages project's env, never in the client.
import { COMMENTS_PER_ISSUE, githubClient, quote, refuse, type Env } from "../../server/github";
import government from "../../src/data/government.json";
import history from "../../src/data/history.json";
import society from "../../src/data/society.json";
import values from "../../src/data/values.json";
import whatIsUk from "../../src/data/what-is-uk.json";
import type { StudyCard } from "../../src/types";

const NOTE_MAX = 500;

// Issue text comes from the deck, not the client: only real card ids are accepted and each gets at most one open
// issue, which caps what an anonymous caller can create.
const cards = new Map(
  ([...government, ...history, ...society, ...values, ...whatIsUk] as StudyCard[]).map((c) => [c.id, c]),
);

export async function onRequestPost({ request, env }: { request: Request; env: Env }): Promise<Response> {
  const input = (await request.json().catch(() => null)) as { id?: unknown; note?: unknown } | null;
  const card = typeof input?.id === "string" ? cards.get(input.id) : undefined;
  if (!card) return Response.json({ error: "unknown card" }, { status: 400 });
  const note = typeof input?.note === "string" ? input.note.trim().slice(0, NOTE_MAX) : "";

  const github = githubClient(env);
  const title = `Flagged card: ${card.id}`;
  const open = await github.openIssues();
  if (!open) return Response.json({ error: "GitHub unavailable" }, { status: 502 });
  const refused = refuse(request, open, new Date());
  if (refused) return refused;
  const existing = open.find((i) => i.title === title);

  const body = [
    note ? `${quote(note)}\n` : "",
    `**Front:** ${card.front}`,
    `**Back:** ${card.back}`,
    `**Hook:** ${card.hook}`,
    card.distractors?.length ? `**Distractors:** ${card.distractors.join(" / ")}` : "",
    `**Ref:** ${card.ref} · \`src/data/${card.chapter}.json\``,
  ]
    .filter(Boolean)
    .join("\n");

  // A repeat flag adds a comment only when it carries a new note; otherwise the open issue already says it all. A
  // card already holding many notes takes no more: past that they are noise, or a flood.
  const res = existing
    ? note && (existing.comments ?? 0) < COMMENTS_PER_ISSUE
      ? await github.comment(existing.number, quote(note))
      : null
    : await github.create(title, body);
  if (res && !res.ok) return Response.json({ error: `GitHub ${res.status}` }, { status: 502 });
  return Response.json({ ok: true });
}
