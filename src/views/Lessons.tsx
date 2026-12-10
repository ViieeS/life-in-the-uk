import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Update } from "../App";
import { UNITS } from "../data/lessons";
import { ITEMS, itemStatus, itemUnits, polishCards, type Item } from "../lib/items";
import {
  CHECKPOINT_SIZE,
  checkpointId,
  canOpen,
  checkpointOf,
  checkpointReadyAt,
  checkpointRun,
  coursePath,
  fadingShare,
  lessonCards,
  lessonReviews,
  lessonRun,
  needsRefresh,
  nextInCourse,
  type CourseItem,
  type Run,
} from "../lib/lessons";
import { loadRun, type RunPlace } from "../lib/savedRun";
import { reviewCards, dueCards, examForecast, isFading as isFadingCard, lessonsGainMore } from "../lib/scheduler";
import { mockResults, type SavedState } from "../lib/storage";
import type { StudyCard, Unit } from "../types";
import { itemImage } from "./Items";
import { LessonRun, timeOfDay } from "./Lesson";
import { Events, EventStrip } from "./Events";
import { Timeline } from "./Timeline";
import { Review } from "./Review";

const PATH = coursePath(UNITS);
/** The "Let's review" round: long enough to matter, short enough to start between lessons. */
const REVIEW_SIZE = 20;
/** A guess at one card's time in a round, for the price on the button: read, pick, glance at the hint. Not measured. */
const SECONDS_PER_CARD = 15;
/** Fading lessons offered on top; the rest are marked in the course below. */
const REFRESH_SHOWN = 2;

/** "Shield", "Shield and Sword", "Shield, Sword and Lute". */
const listed = (names: string[]) => (names.length < 2 ? names.join("") : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`);


/**
 * The course. On top, at most a few things to tap: review when cards are due, the next lesson, lessons worth a
 * refresh. Below, the units, folded, so ~200 lessons don't make one endless list; each closes with its checkpoint.
 */
export function Lessons({
  deck,
  state,
  update,
  focus,
}: {
  deck: StudyCard[];
  state: SavedState;
  update: Update;
  /** A part to scroll to, asked for from Progress; a new `id` asks again. */
  focus: { part: Item["id"]; id: number } | null;
}) {
  // `attempt` keys the run, so opening the same checkpoint again starts it afresh. A run left open when the app was
  // closed comes back as it was.
  const [open, setOpen] = useState<{ item: CourseItem; run: Run; attempt: number; resume?: RunPlace } | null>(() => {
    const place = loadRun(deck);
    const item = place && PATH.find((i) => i.id === place.id);
    if (!place || !item) return null;
    const run = item.kind === "lesson" ? lessonRun(item.lesson, deck, state.progress, place.cards.filter((c) => !lessonCards(item.lesson, deck).includes(c))) : checkpointOf(item.unit, place.cards, deck, state.progress);
    return { item, run, attempt: 0, resume: place };
  });
  // The timeline of events, or its ordering round, covering the course.
  const [timeline, setTimeline] = useState<"events" | "round" | null>(null);
  const [unfolded, setUnfolded] = useState<Unit>();
  // A review round: "Let's review" (the most at risk of the due cards) or a fading lesson's polish. `id` keys it.
  const [round, setRound] = useState<{ cards: StudyCard[]; id: number } | null>(null);
  const now = new Date();
  // Scrolls to the part Progress asked for, unless a lesson is open: then the tab just shows the lesson.
  useEffect(() => {
    if (focus && !open) document.getElementById(`part-${focus.part}`)?.scrollIntoView({ block: "start" });
  }, [focus?.id]);
  // A checkpoint waiting out its pause opens by itself: nothing else redraws the course while it sits on screen.
  const [, redraw] = useState(0);
  const nextOpening = Math.min(...PATH.map((item) => (item.kind === "checkpoint" ? (checkpointReadyAt(state, item.id, now)?.getTime() ?? Infinity) : Infinity)));
  useEffect(() => {
    if (nextOpening === Infinity) return;
    const t = setTimeout(() => redraw((n) => n + 1), nextOpening - Date.now() + 1000);
    return () => clearTimeout(t);
  }, [nextOpening]);
  const upNext = nextInCourse(PATH, deck, state, now);
  // Where the course was scrolled when a lesson or the timeline covered it, so closing comes back to the same place.
  const listScroll = useRef<number | null>(null);
  const showingList = !open && !timeline && !round;
  useLayoutEffect(() => {
    if (!showingList || listScroll.current === null) return;
    scrollTo(0, listScroll.current);
    listScroll.current = null;
  }, [showingList]);
  const leaveList = () => {
    if (showingList) listScroll.current = scrollY;
    scrollTo(0, 0);
  };
  const go = (item: CourseItem | null) => {
    if (item) leaveList();
    // The run is built once, on opening: a checkpoint picks its cards from the progress at that moment.
    setOpen(
      (prev) =>
        item && {
          item,
          run: item.kind === "lesson" ? lessonRun(item.lesson, deck, state.progress, lessonReviews(item.lesson, deck, state, new Date())) : checkpointRun(item.unit, UNITS, deck, state.progress, state.checkpointTries[item.id]?.missed),
          attempt: (prev?.attempt ?? 0) + 1,
        },
    );
  };

  const review = (cards: number | StudyCard[]) => {
    leaveList();
    setRound((prev) => ({ cards: typeof cards === "number" ? reviewCards(deck, state.progress, new Date(), cards) : cards, id: (prev?.id ?? 0) + 1 }));
  };

  if (round) return <Review key={round.id} deck={deck} state={state} update={update} cards={round.cards} exitLabel="Lessons" onExit={() => setRound(null)} />;
  if (timeline === "round") return <Timeline deck={deck} state={state} update={update} onExit={() => (setTimeline("events"), scrollTo(0, 0))} />;
  if (timeline === "events") {
    return <Events deck={deck} progress={state.progress} onBack={() => setTimeline(null)} onRound={() => (setTimeline("round"), scrollTo(0, 0))} />;
  }
  if (open) {
    // Where "Up next" will point once this run is done: after a refresh of an old lesson, not the lesson after it.
    const after = nextInCourse(PATH, deck, state, now, open.item);
    return (
      <LessonRun
        key={open.attempt}
        run={open.run}
        resume={open.resume}
        state={state}
        update={update}
        next={after}
        onOpen={go}
        onExit={() => go(null)}
      />
    );
  }

  const due = dueCards(deck, state.progress, now).length;
  const reviewSize = Math.min(due, REVIEW_SIZE);
  const worn = ITEMS.filter((i) => itemStatus(i, UNITS, deck, state, now).state === "worn");
  const fading = PATH.filter((item): item is CourseItem & { kind: "lesson" } => item.kind === "lesson" && needsRefresh(item.lesson, deck, state, now));
  const share = (item: CourseItem & { kind: "lesson" }) => fadingShare(item.lesson, deck, state.progress, now);
  const toRefresh = [...fading].sort((a, b) => share(b) - share(a)).slice(0, REFRESH_SHOWN);
  // While much of the deck is unmet, new lessons lift the pass chance more than any review: they go first. In express
  // mode always: new cards are what it is for.
  const gainsMore = !!upNext && lessonsGainMore(examForecast(deck, state.progress, now, mockResults(state)));
  const lessonsFirst = !!upNext && (state.express || gainsMore);

  const row = (item: CourseItem, label: string) => {
    const finished = !!state.lessons[item.id];
    if (item.kind === "checkpoint") {
      const open = canOpen(item, deck, state, now);
      const readyAt = checkpointReadyAt(state, item.id, now);
      return (
        <li>
          <button class={item === upNext ? "checkpoint next" : finished ? "checkpoint finished" : "checkpoint"} disabled={!open} onClick={() => go(item)}>
            <span class="node">★</span>
            <span>
              Checkpoint
              <small>
                {open
                  ? `${CHECKPOINT_SIZE} questions from this unit and earlier ones`
                  : readyAt
                    ? `Try again from ${timeOfDay(readyAt)}, with the cards you missed`
                    : "Opens when all lessons above are done"}
              </small>
            </span>
          </button>
        </li>
      );
    }
    const cards = lessonCards(item.lesson, deck);
    const unseen = cards.filter((c) => !state.progress[c.id]).length;
    const isFading = fading.includes(item);
    // A fading lesson can be refreshed by a short round of just its fading cards, offered beside it. The lesson itself
    // stays one tap away, with its story: only a card never met needs it, but rereading is the learner's call.
    const toPolish = isFading && unseen === 0 ? cards.filter((c) => isFadingCard(state.progress[c.id], now)) : [];
    return (
      <li class={toPolish.length ? "with-round" : undefined}>
        <button class={item === upNext ? "next" : isFading ? "fading" : finished ? "finished" : ""} onClick={() => go(item)}>
          <span class="node">{isFading ? "↻" : finished ? "✓" : label}</span>
          <span>
            {item.lesson.title}
            <small>
              {toPolish.length
                ? `Fading: ${toPolish.length} of ${cards.length} ${cards.length === 1 ? "card" : "cards"}`
                : `${isFading ? "New cards added: go through it again · " : ""}${cards.length} questions${unseen > 0 ? ` · ${unseen} new to you` : ""}`}
            </small>
          </span>
        </button>
        {toPolish.length > 0 && (
          <button class="quick-round" onClick={() => review(toPolish)}>
            Quick round
          </button>
        )}
      </li>
    );
  };

  const upNextBlock = upNext && (
    <>
      <h2 class="eyebrow">Up next · {upNext.unit.title}</h2>
      <ol class="path">{row(upNext, "▶")}</ol>
      {gainsMore && <p class="meta gain">New lessons add the most to your pass chance now.</p>}
    </>
  );
  const expressNote = state.express && (
    <p class="meta express">
      {upNext ? "Express: new cards only, reviews when you choose." : "Express: every card met. Checkpoints are in the course."}{" "}
      <button class="link" onClick={() => update((s) => ({ ...s, express: false }))}>
        Turn off
      </button>
    </p>
  );

  return (
    <section class="lessons">
      {expressNote}
      {lessonsFirst && upNextBlock}
      {due > 0 && (
        <button class="cta" onClick={() => review(reviewSize)}>
          <strong>Let's review</strong>
          <small>
            {due} {due === 1 ? "card is" : "cards are"} due{due > reviewSize ? ` · the ${reviewSize} most at risk first` : ""} · {`~${Math.max(1, Math.round((reviewSize * SECONDS_PER_CARD) / 60))} min`}
          </small>
          {worn.length > 0 && <small>{listed(worn.map((i) => i.title))} worn: polish {worn.length === 1 ? "it" : "them"} in the course below</small>}
        </button>
      )}
      {!lessonsFirst && upNextBlock}
      {toRefresh.length > 0 && (
        <>
          <h2 class="eyebrow">Needs a refresh</h2>
          <ol class="path">{toRefresh.map((item) => row(item, "↻"))}</ol>
        </>
      )}
      <EventStrip deck={deck} progress={state.progress} onOpen={() => (leaveList(), setTimeline("events"))} />
      <h2 class="eyebrow">Course</h2>
      {ITEMS.map((part) => {
        // Each part of the course earns its item: the header says what's left for it, or how it looks now.
        const units = itemUnits(part, UNITS, deck);
        const { state: s, left, due } = itemStatus(part, UNITS, deck, state, now);
        return (
          <div class={`part ${s}`} id={`part-${part.id}`}>
            <div class="part-head">
              <img src={itemImage(part, s)} width={128} height={128} alt="" />
              <div>
                <h3>{part.part}</h3>
                <small>
                  {s === "missing"
                    ? `★ ${units.length - left} of ${units.length} checkpoints for the ${part.title}`
                    : s === "worn"
                      ? `${part.title} · worn: ${due} cards are due`
                      : `${part.title} · shining`}
                </small>
              </div>
              {s === "worn" && (
                <button class="polish" onClick={() => review(polishCards(part, deck, state.progress, now))}>
                  Polish
                </button>
              )}
            </div>
            <ul class="units">
              {units.map((u) => {
                const done = u.lessons.filter((l) => state.lessons[l.id]).length;
                const passed = !!state.lessons[checkpointId(u)];
                const isOpen = u === unfolded;
                const items = PATH.filter((item) => item.unit === u);
                return (
                  <li>
                    <button class="unit" aria-expanded={isOpen} onClick={() => setUnfolded(isOpen ? undefined : u)}>
                      <span>
                        {u.title}{" "}
                        <span class={passed ? "star" : "star empty"} title={passed ? "Checkpoint passed" : "Checkpoint not passed yet"}>
                          {passed ? "★" : "☆"}
                        </span>
                      </span>
                      <small>
                        {done}/{u.lessons.length}
                      </small>
                      <span class="meter" aria-hidden="true">
                        <span style={{ width: `${(100 * done) / u.lessons.length}%` }} />
                      </span>
                    </button>
                    {isOpen && <ol class="path">{items.map((item, i) => row(item, String(i + 1)))}</ol>}
                  </li>
                );
              })}
            </ul>
          </div>
        );
      })}
    </section>
  );
}
