import { useState } from "preact/hooks";
import { versionLabel } from "../lib/version";
import { Credits } from "./Credit";
import { Icon, type IconName } from "./Icon";
import { NoteForm } from "./NoteForm";

/** All a first visit needs; the sections below hold the rules. */
const PLAN: [string, string][] = [
  ["Do the next lesson", "A short story, then questions about it."],
  ["Tap \"Let's review\" when it shows", "Cards you're about to forget come back for a quick round."],
  ["Pass the checkpoint at the end of a unit", "75% right on the first try earns its star."],
];

const SECTIONS: { icon: IconName; title: string; summary: string; points: string[] }[] = [
  {
    icon: "lessons",
    title: "Lessons and checkpoints",
    summary: "The course, step by step",
    points: [
      "The course follows the handbook, in four parts; each part earns an item.",
      "A lesson tells a short story, then asks: pick the answer, pick the items of a long list, match the pairs, place the answers of two questions easy to mix up, put in order.",
      "After each answer you see the right one and its hint.",
      "Each unit ends with a checkpoint that mixes in older cards. Its star takes 75% right on the first try, the real pass mark.",
      "In a checkpoint you tap an answer, then Check. Each question is timed, longer ones get more time, and running out counts as a miss. No hints show: they could give away the next answers.",
      "A checkpoint question left for another app comes back later, not counted.",
      "Missed the star, or left after an answer? Try again 4 hours later, with the cards you missed.",
      "A lesson marked ↻ is fading: go through it again.",
      "\"Let's review\" on top asks the cards you're most likely to forget. Your answers decide when each comes back: a wrong one returns soon.",
      "Short of time? Turn on Express mode in Progress → Settings: lessons ask only cards you haven't met, and checkpoints wait. Review when you choose.",
      "The timeline round at the bottom puts dated events in order.",
    ],
  },
  {
    icon: "hint",
    title: "Hints and pictures",
    summary: "In your language, up close",
    points: [
      "Turn on a hint language in Progress → Settings. Then tap the translate button on a hint to read it in that language, and tap it again for English.",
      "Tap a picture to see it full screen; pinch or double-tap to zoom in.",
    ],
  },
  {
    icon: "exam",
    title: "Practice",
    summary: "Mock tests and your mistakes",
    points: [
      "On top: your chance to pass if you took the test now, from what you know and your mock test scores.",
      "A mock test is 24 questions in 45 minutes, like the real one.",
      "A rough guide, not a guarantee: start once about half the lessons are done (Progress).",
      "Change any answer until you finish; the clock keeps running if you leave the app.",
      "Every wrong answer, in lessons, reviews or mock tests, joins Mistakes. A right answer there clears it.",
      "Mistakes opens any time, but it's best once 24 of them are a day old: it's highlighted then. Right after a miss you still remember the answer.",
      "Consistent scores of 21+ suggest you're close.",
    ],
  },
  {
    icon: "rank",
    title: "Rank, items and streak",
    summary: "What the stars bring",
    points: [
      "Your rank rises with checkpoint stars: Peasant at 1, Squire at 4, Knight at 9, Loremaster at 15. Archsage, the top rank, takes all 24 stars and one passed mock test (18/24).",
      "Each of the four parts of the course earns its item once every checkpoint in it has a star.",
      "An item wears when a tenth of its cards are slipping: due again, or forgotten and not yet answered right. A review, a mock test or Polish make it shine again.",
      "A finished lesson, checkpoint, review, Mistakes round, practice round, mock test or timeline round keeps your 🔥 streak; a round left halfway does not.",
    ],
  },
  {
    icon: "stats",
    title: "Progress",
    summary: "Where you stand, and a backup",
    points: [
      "Tap an item to see it up close, what it covers and how it stands; polish a worn one from there.",
      "A rough forecast of your test score today, the hardest cards to practise, cards learned by chapter and settings.",
      "Your progress lives on this phone only: export a backup every week or two.",
    ],
  },
  {
    icon: "flag",
    title: "Something wrong?",
    summary: "Flag a card",
    points: [
      "Tap the flag in the corner of any card that looks wrong, in lessons, reviews, Mistakes or the mock test.",
      "Add a note if you like. It is posted as a public GitHub issue, so leave out personal details.",
    ],
  },
];

const SOURCES: { group: string; items: { name: string; url: string; why: string }[] }[] = [
  {
    group: "Understand",
    items: [
      {
        name: "UK Life Prep (YouTube)",
        url: "https://www.youtube.com/@uklifeprep",
        why: "The handbook explained chapter by chapter, plus the most common questions.",
      },
    ],
  },
  {
    group: "Check yourself",
    items: [
      {
        name: "Life in the UK Test Web — exams",
        url: "https://lifeintheuktestweb.co.uk/exams/",
        why: "17 exams in the real format. Some questions go beyond the handbook (e.g. Brexit) — don't memorise those.",
      },
    ],
  },
  {
    group: "Official",
    items: [
      {
        name: "Life in the United Kingdom: A Guide for New Residents",
        url: "https://www.officiallifeintheuk.co.uk/official-guide-new-residents-book",
        why: "The handbook — the test asks only what's in it. Also as eBook and audio.",
      },
      {
        name: "GOV.UK: Life in the UK Test",
        url: "https://www.gov.uk/life-in-the-uk-test",
        why: "£50, 24 questions, 45 minutes. Book online at least 3 days ahead.",
      },
    ],
  },
];

export function Guide({ onStart }: { onStart: () => void }) {
  return (
    <section class="guide">
      <h1>How to use</h1>
      <h2>Every day</h2>
      <ol class="plan">
        {PLAN.map(([title, text]) => (
          <li>
            <strong>{title}</strong>
            <small>{text}</small>
          </li>
        ))}
      </ol>
      <h2>More</h2>
      {/* Collapsed to a line each, so the plan above is what a first visit reads; details hold the rules. */}
      {SECTIONS.map((s) => (
        <details class="topic">
          <summary>
            <Icon name={s.icon} />
            <span>
              <strong>{s.title}</strong>
              <small>{s.summary}</small>
            </span>
          </summary>
          <ul>
            {s.points.map((p) => (
              <li>{p}</li>
            ))}
          </ul>
        </details>
      ))}

      <button class="primary start" onClick={onStart}>
        Start the lessons
      </button>

      {SOURCES.map((s) => (
        <>
          <h2>{s.group}</h2>
          <ul class="sources">
            {s.items.map((i) => (
              <li>
                <a href={i.url} target="_blank" rel="noopener noreferrer">
                  {i.name}
                </a>
                <small>{i.why}</small>
              </li>
            ))}
          </ul>
        </>
      ))}

      <h2>Feedback</h2>
      <Feedback />
      <Credits />
      <p class="meta version">Version {versionLabel()}</p>
    </section>
  );
}

type FeedbackState = "idle" | "writing" | "sending" | "sent" | "failed";

/** A card that asks for feedback, holds the form, and says plainly whether the message got through. */
function Feedback() {
  const [state, setState] = useState<FeedbackState>("idle");
  // Kept until the send succeeds, so a failed one can be retried without retyping.
  const [draft, setDraft] = useState("");

  const send = async (text: string) => {
    setDraft(text);
    setState("sending");
    const res = await fetch("/api/feedback", { method: "POST", body: JSON.stringify({ text }) }).catch(() => null);
    if (res?.ok) setDraft("");
    setState(res?.ok ? "sent" : "failed");
  };

  if (state === "sent") {
    return (
      <div class="feedback sent" role="status">
        <span class="feedback-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round">
            <path d="M5 12.5l4.5 4.5L19 7.5" />
          </svg>
        </span>
        <div>
          <strong>Thanks!</strong>
          <p>Your message is posted on GitHub.</p>
          <button class="link" onClick={() => setState("writing")}>
            Send another
          </button>
        </div>
      </div>
    );
  }

  return (
    <div class="feedback">
      <div class="feedback-head">
        <span class="feedback-icon" aria-hidden="true">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round">
            <path d="M4 5h16v11H9l-5 4z" />
          </svg>
        </span>
        <div>
          <strong>Found a bug or have an idea?</strong>
          <p>Write a line. It is posted as a public GitHub issue, so leave out personal details.</p>
        </div>
      </div>
      {state === "writing" || state === "failed" ? (
        <>
          {state === "failed" && <p class="feedback-error">Not sent — no connection? Your text is kept, try again.</p>}
          <NoteForm
            placeholder="A bug, an idea, anything that would make studying easier"
            required
            initial={draft}
            onSend={send}
            onCancel={() => setState("idle")}
          />
        </>
      ) : (
        <button class="secondary" disabled={state === "sending"} onClick={() => setState("writing")}>
          {state === "sending" ? "Sending…" : "Send feedback"}
        </button>
      )}
    </div>
  );
}
