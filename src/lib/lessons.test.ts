import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import { UNITS } from "../data/lessons";
import type { StudyCard } from "../types";
import {
  abandonCheckpoint,
  answerLimitMs,
  canOpen,
  checkpointOf,
  askStep,
  CHECKPOINT_EARLIER,
  CHECKPOINT_PAUSE_MS,
  checkpointReadyAt,
  CHECKPOINT_SIZE,
  checkpointId,
  checkpointRun,
  checkpointStars,
  contrastPair,
  coursePath,
  finishRun,
  isPassed,
  lessonCards,
  LESSON_REVIEWS,
  lessonReviews,
  lessonRun,
  lessonSteps,
  needsRefresh,
  nextInCourse,
  reviewExtras,
  stepCards,
  withoutCard,
} from "./lessons";
import { dueCards, State, grade } from "./scheduler";
import { parseState, restoreCard, skipCard, studyDeck } from "./storage";

const lessons = UNITS.flatMap((u) => u.lessons);
const ids = new Set(deck.map((c) => c.id));

describe("lesson content", () => {
  it("puts every deck card in exactly one lesson", () => {
    // Lessons are the only way new cards reach the schedule, so a card left out would never be learnt.
    const used = lessons.flatMap((l) => l.story.flatMap((b) => b.cards));
    for (const id of used) expect(ids.has(id), `unknown card ${id}`).toBe(true);
    expect(new Set(used).size).toBe(used.length);
    expect(deck.filter((c) => !used.includes(c.id)).map((c) => c.id)).toEqual([]);
    expect(new Set(lessons.map((l) => l.id)).size).toBe(lessons.length);
  });

  it.each(lessons.map((l) => [l.id, l] as const))("%s has a story and tasks that can be done", (_, lesson) => {
    expect(lesson.story.length).toBeGreaterThan(0);
    for (const b of lesson.story) expect(b.text).toMatch(/\*\*.+?\*\*/);
    // A label shared by two pairs would make the match ambiguous.
    for (const side of [0, 1]) expect(new Set(lesson.match.map((p) => p[side])).size).toBe(lesson.match.length);
    expect(lesson.match.length).toBeGreaterThanOrEqual(3);
    if (lesson.order) expect(new Set(lesson.order).size).toBe(lesson.order.length);
    // A date keyed by a label the order no longer has would silently never show.
    for (const [label, when] of Object.entries(lesson.orderWhen ?? {})) {
      expect(lesson.order, `orderWhen label "${label}"`).toContain(label);
      expect(when.length).toBeLessThanOrEqual(18);
    }
  });

  // The story is drawn as a thread with the dates above it: a date earlier than the one above reads as a mistake
  // ("1935", then "1930s"). Dates are compared by the year they start at.
  it.each(lessons.map((l) => [l.id, l] as const))("%s tells its dated beats in order", (_, lesson) => {
    const startYear = (when: string): number | undefined => {
      if (/years ago|^(before|pre-|to )/i.test(when)) return undefined;
      const bc = /(\d+)\s*BC/.exec(when);
      if (bc) return -Number(bc[1]);
      const century = /(\d+)(st|nd|rd|th)\b/.exec(when);
      if (century) return (Number(century[1]) - 1) * 100;
      // A day of the month ("25 December") is not a year; a festival's date has no year at all.
      const year = /AD (\d+)|\b(\d{3,4})(?!\d)/.exec(when);
      // "Late 1970s" reads after "1973".
      return year ? Number(year[1] ?? year[2]) + (/^late\b/i.test(when) ? 7 : 0) : undefined;
    };
    const dated = lesson.story.flatMap((b) => (b.when && startYear(b.when) !== undefined ? [{ when: b.when, year: startYear(b.when)! }] : []));
    const backwards = dated.filter((b, i) => i > 0 && b.year < dated[i - 1].year).map((b, i) => `${dated[dated.indexOf(b) - 1].when} → ${b.when}`);
    expect(backwards).toEqual([]);
  });
});

const now = new Date(2026, 9, 7, 12);
const DAY = 24 * 60 * 60 * 1000;
/** A card learnt long ago and due again `daysOverdue` days ago (negative: due in the future). */
const learnt = (daysOverdue: number) => ({ ...grade(undefined, 3, now), state: State.Review, due: new Date(now.getTime() - daysOverdue * DAY) });

describe("lessonSteps", () => {
  it("asks every card once, matches halfway and orders last", () => {
    const lesson = lessons.find((l) => l.order)!;
    const steps = lessonSteps(lesson, deck, () => false);
    const asked = steps.flatMap((s) => (s.kind === "choose" || s.kind === "tiles" ? [s.question.card.id] : []));
    expect(asked.sort()).toEqual(lessonCards(lesson, deck).map((c) => c.id).sort());
    expect(steps.filter((s) => s.kind === "match")).toHaveLength(1);
    expect(steps.at(-1)!.kind).toBe("order");
  });
});

describe("answerLimitMs", () => {
  const card = deck[0];
  const choose = (front: string, options: string[]) => ({ kind: "choose" as const, question: { card: { ...card, front }, options, correct: options[0] } });

  it("gives a longer question more time, in whole seconds", () => {
    const short = answerLimitMs(choose("When?", ["1066", "1215", "1485", "1603"]));
    const long = answerLimitMs(choose("When ".repeat(30), ["the year the Normans came", "x", "y", "z"]));
    expect(short % 1000).toBe(0);
    expect(long).toBeGreaterThan(short + 10_000);
  });

  it("adds time for each tile to pick", () => {
    const front = "Which are the five principles?";
    const pool = ["a", "b", "c", "d", "e", "f"];
    const tiles = (items: string[]) => ({ kind: "tiles" as const, question: { card: { ...card, front }, items, pool } });
    expect(answerLimitMs(tiles(pool.slice(0, 5)))).toBeGreaterThan(answerLimitMs(tiles(pool.slice(0, 3))));
  });

  it("leaves every deck question at least 10 and at most 45 seconds", () => {
    // Bounds of the formula on today's deck: a question past them means its text, or the formula, needs a look.
    const limits = deck.map((c) => answerLimitMs(askStep(c, deck, () => 0.5)));
    expect(Math.min(...limits)).toBeGreaterThanOrEqual(10_000);
    expect(Math.max(...limits)).toBeLessThanOrEqual(45_000);
  });
});

describe("contrastPair", () => {
  it("pairs a card only with a confusable that is in the lesson or already known", () => {
    // Every lesson, with nothing known: a partner from another lesson would teach a card ahead of its lesson.
    for (const lesson of lessons) {
      const cards = lessonCards(lesson, deck);
      const pair = contrastPair(cards, deck, () => false, Math.random);
      if (!pair) continue;
      expect(cards).toContain(pair[0]);
      expect(cards).toContain(pair[1]);
      expect(pair[0].confusableWith).toContain(pair[1].id);
      expect(pair[0].back).not.toBe(pair[1].back);
      // The step shows questions without options, so "which of these" would hang.
      expect(pair.map((c) => /\b(of these|of the following)\b/i.test(c.front))).toEqual([false, false]);
    }
  });

  it("never pairs answers that don't tell the cards apart", () => {
    // Both "No — linked, not part of the UK"; and one name inside the other.
    for (const [a, b] of [
      ["w-crown-dep-status", "w-overseas-status"],
      ["s-christie-detective", "s-mousetrap-author"],
    ]) {
      const pair = deck.filter((c) => c.id === a || c.id === b);
      expect(contrastPair(pair, deck, () => false, Math.random)).toBeNull();
    }
  });

  it("asks first a pair already mixed up: two lapses between them", () => {
    const cards = deck.filter((c) => ["h-caesar", "h-claudius", "h-stonehenge", "h-maiden-castle"].includes(c.id));
    const mixedUp = { "h-maiden-castle": { ...grade(undefined, 3, new Date()), lapses: 2 } };
    for (let i = 0; i < 20; i++) {
      const pair = contrastPair(cards, deck, () => true, Math.random, mixedUp);
      expect(pair?.map((c) => c.id).sort()).toEqual(["h-maiden-castle", "h-stonehenge"]);
    }
  });

  it("finds pairs in a good share of lessons once earlier cards are known", () => {
    const withPair = lessons.filter((l) => contrastPair(lessonCards(l, deck), deck, () => true, Math.random));
    expect(withPair.length).toBeGreaterThan(lessons.length / 2);
  });
});

describe("reviewExtras", () => {
  const byId = (...wanted: string[]) => wanted.map((id) => deck.find((c) => c.id === id)!);
  const known = (cards: StudyCard[]) => Object.fromEntries(cards.map((c) => [c.id, grade(undefined, 3, new Date())]));

  it("puts a round's dated cards in order, one per year, dated as the timeline is", () => {
    const cards = byId("h-1066", "h-caesar", "h-claudius", "h-land-bridge", "h-sutton-hoo");
    const order = reviewExtras(cards, deck, known(cards)).find((s) => s.kind === "order");
    expect(order).toEqual({
      kind: "order",
      items: ["Britain becomes an island", "Julius Caesar's unsuccessful invasion", "Emperor Claudius's successful Roman invasion", "Norman Conquest: Battle of Hastings"],
      when: expect.objectContaining({ "Britain becomes an island": "10,000 years ago", "Julius Caesar's unsuccessful invasion": "55 BC" }),
    });
  });

  it("asks a confusable pair the round holds, and nothing when it has neither a pair nor three years", () => {
    const pair = byId("h-stonehenge", "h-maiden-castle");
    expect(reviewExtras(pair, deck, known(pair)).map((s) => s.kind)).toEqual(["contrast"]);
    const loose = byId("h-1066", "h-land-bridge");
    expect(reviewExtras(loose, deck, known(loose))).toEqual([]);
  });
});

describe("finishRun", () => {
  it("schedules new cards, grades misses on known ones, and leaves a right one not due as it is", () => {
    // Arrange: the Romans lesson; Boudicca and Hadrian learnt and not due, Hadrian missed; Caesar right, Claudius wrong.
    const lesson = lessons.find((l) => l.id === "romans")!;
    const notDue = learnt(-10);
    const hadrian = lessonCards(lesson, deck).find((c) => c.id.startsWith("h-hadrian"))!.id;
    const state = { ...parseState("{}", now), progress: { "h-boudicca": notDue, [hadrian]: notDue } };
    const firstTry = { "h-boudicca": true, "h-caesar": true, "h-claudius": false, [hadrian]: false };
    // Act
    const after = finishRun(state, lessonRun(lesson, deck, state.progress), firstTry, now);
    // Assert
    expect(after.progress["h-boudicca"]).toBe(notDue);
    expect(after.progress[hadrian]).toEqual(grade(notDue, 1, now));
    expect(after.progress["h-caesar"]).toEqual(grade(undefined, 3, now));
    expect(after.progress["h-claudius"]).toEqual(grade(undefined, 2, now));
    expect(after.lessons.romans).toBe("2026-10-07");
    expect(after.lastStudyDay).toBe("2026-10-07");
  });
});

describe("lesson reviews", () => {
  const lesson = lessons.find((l) => l.id === "romans")!;
  const own = lessonCards(lesson, deck).map((c) => c.id);
  const others = deck.filter((c) => !own.includes(c.id)).slice(0, 6).map((c) => c.id);

  it("picks a few due cards from other lessons, never the lesson's own or one not due", () => {
    // Arrange: two own cards and five others due, one other not due yet.
    const progress = Object.fromEntries([...own.slice(0, 2), ...others.slice(0, 5)].map((id, i) => [id, learnt(i + 1)]));
    progress[others[5]] = learnt(-10);
    // Act
    const picked = lessonReviews(lesson, deck, { ...parseState("{}", now), progress }, now).map((c) => c.id);
    // Assert
    expect(picked).toHaveLength(LESSON_REVIEWS);
    for (const id of picked) expect(others.slice(0, 5)).toContain(id);
  });

  it("asks none in express mode, though cards are due", () => {
    // Arrange
    const progress = Object.fromEntries(others.slice(0, 5).map((id, i) => [id, learnt(i + 1)]));
    const state = { ...parseState("{}", now), progress, express: true };
    // Act
    const picked = lessonReviews(lesson, deck, state, now);
    // Assert
    expect(picked).toEqual([]);
  });

  it("asks the reviews among the lesson's questions, marks them, and grades them with the lesson", () => {
    // Arrange
    const due = learnt(3);
    const review = deck.find((c) => c.id === others[0])!;
    const state = { ...parseState("{}", now), progress: { [review.id]: due } };
    // Act
    const run = lessonRun(lesson, deck, state.progress, [review]);
    const after = finishRun(state, run, { [review.id]: true }, now);
    // Assert
    expect(run.earlier).toEqual([review.id]);
    expect(run.steps().some((s) => (s.kind === "choose" || s.kind === "tiles") && s.question.card.id === review.id)).toBe(true);
    expect(after.progress[review.id]).toEqual(grade(due, 3, now));
  });
});

describe("isPassed", () => {
  it("gives a checkpoint its star only at the test's pass mark, on the first try", () => {
    // Arrange: a checkpoint over 12 known cards.
    const unit = UNITS[2];
    const progress = Object.fromEntries(unit.lessons.flatMap((l) => lessonCards(l, deck)).map((c) => [c.id, learnt(1)]));
    const run = checkpointRun(unit, UNITS, deck, progress);
    const firstTry = (right: number) => Object.fromEntries(run.cards.map((c, i) => [c.id, i < right]));
    const state = { ...parseState("{}", now), progress };
    // Act, Assert
    expect(isPassed(run, firstTry(9))).toBe(true);
    expect(isPassed(run, firstTry(8))).toBe(false);
    expect(finishRun(state, run, firstTry(8), now).lessons[run.id]).toBeUndefined();
    expect(finishRun(state, run, firstTry(9), now).lessons[run.id]).toBe("2026-10-07");
  });

  it("makes a failed checkpoint wait, keeps its misses for the next try, and clears both once passed", () => {
    // Arrange
    const unit = UNITS[2];
    const progress = Object.fromEntries(unit.lessons.flatMap((l) => lessonCards(l, deck)).map((c) => [c.id, learnt(1)]));
    const run = checkpointRun(unit, UNITS, deck, progress);
    const firstTry = (right: number) => Object.fromEntries(run.cards.map((c, i) => [c.id, i < right]));
    // Act
    const failed = finishRun({ ...parseState("{}", now), progress }, run, firstTry(8), now);
    const passed = finishRun(failed, run, firstTry(12), new Date(now.getTime() + CHECKPOINT_PAUSE_MS));
    // Assert
    expect(failed.checkpointTries[run.id].missed).toEqual(run.cards.slice(8).map((c) => c.id));
    expect(checkpointReadyAt(failed, run.id, now)).toEqual(new Date(now.getTime() + CHECKPOINT_PAUSE_MS));
    expect(checkpointReadyAt(failed, run.id, new Date(now.getTime() + CHECKPOINT_PAUSE_MS))).toBeNull();
    expect(passed.checkpointTries[run.id]).toBeUndefined();
  });

  it("counts a checkpoint left after an answer as a try, and one left before any as nothing", () => {
    const unit = UNITS[2];
    const progress = Object.fromEntries(unit.lessons.flatMap((l) => lessonCards(l, deck)).map((c) => [c.id, learnt(1)]));
    const run = checkpointRun(unit, UNITS, deck, progress);
    const state = { ...parseState("{}", now), progress };
    expect(abandonCheckpoint(state, run, {}, now)).toBe(state);
    expect(abandonCheckpoint(state, run, { [run.cards[0].id]: false }, now).checkpointTries[run.id].missed).toEqual([run.cards[0].id]);
  });

  it("never passes a checkpoint with no cards to ask", () => {
    const empty = checkpointRun(UNITS[2], UNITS, deck, {});
    expect(empty.cards).toEqual([]);
    expect(isPassed(empty, {})).toBe(false);
  });
});

describe("needsRefresh", () => {
  it("flags a finished lesson once half its cards are due again", () => {
    const lesson = lessons.find((l) => l.id === "romans")!;
    const cards = lessonCards(lesson, deck);
    const half = Math.ceil(cards.length / 2);
    const progress = Object.fromEntries(cards.map((c, i) => [c.id, learnt(i < half ? 1 : -10)]));
    const state = { ...parseState("{}", now), progress, lessons: { romans: "2026-09-01" } };
    expect(needsRefresh(lesson, deck, state, now)).toBe(true);
    expect(needsRefresh(lesson, deck, { ...state, lessons: {} }, now)).toBe(false);
    const fresh = Object.fromEntries(cards.map((c) => [c.id, learnt(-10)]));
    expect(needsRefresh(lesson, deck, { ...state, progress: fresh }, now)).toBe(false);
  });

  it("flags a finished lesson with a card never met, added after it was done", () => {
    const lesson = lessons.find((l) => l.id === "romans")!;
    const [added, ...rest] = lessonCards(lesson, deck);
    const progress = Object.fromEntries(rest.map((c) => [c.id, learnt(-10)]));
    const state = { ...parseState("{}", now), progress, lessons: { romans: "2026-09-01" } };
    expect(needsRefresh(lesson, deck, state, now)).toBe(true);
    expect(needsRefresh(lesson, deck, { ...state, progress: { ...progress, [added.id]: learnt(-10) } }, now)).toBe(false);
  });

  it("flags only a lesson with a card never met in express mode, not a fading one", () => {
    // Arrange: a finished lesson, every card met and overdue; then the same with one card never met.
    const lesson = lessons.find((l) => l.id === "romans")!;
    const [added, ...rest] = lessonCards(lesson, deck);
    const fading = Object.fromEntries([added, ...rest].map((c) => [c.id, learnt(5)]));
    const state = { ...parseState("{}", now), progress: fading, lessons: { romans: "2026-09-01" }, express: true };
    const { [added.id]: _unmet, ...withNew } = fading;
    // Act / Assert
    expect(needsRefresh(lesson, deck, state, now)).toBe(false);
    expect(needsRefresh(lesson, deck, { ...state, progress: withNew }, now)).toBe(true);
  });

  it("doesn't flag a lesson just finished, though its new cards are due within minutes", () => {
    const lesson = lessons.find((l) => l.id === "romans")!;
    const run = lessonRun(lesson, deck, {});
    const firstTry = Object.fromEntries(run.cards.map((c) => [c.id, true]));
    const after = finishRun(parseState("{}", now), run, firstTry, now);
    expect(needsRefresh(lesson, deck, after, now)).toBe(false);
  });
});

describe("coursePath", () => {
  it("closes every unit with its checkpoint", () => {
    const path = coursePath(UNITS);
    expect(path.filter((i) => i.kind === "checkpoint")).toHaveLength(UNITS.length);
    for (const u of UNITS) expect(path.filter((i) => i.unit === u).at(-1)).toMatchObject({ kind: "checkpoint", id: `${u.id}-checkpoint` });
  });
});

describe("nextInCourse", () => {
  // The first unit done, every card met: its checkpoint opens.
  const path = coursePath(UNITS);
  const [first, second] = UNITS;
  const met = Object.fromEntries(first.lessons.flatMap((l) => lessonCards(l, deck)).map((c) => [c.id, learnt(-10)]));
  const done = Object.fromEntries(first.lessons.map((l) => [l.id, "2026-10-01"]));
  const state = { ...parseState("{}", now), progress: met, lessons: done };

  it("points at the first item not done that is open: here the unit's checkpoint", () => {
    expect(nextInCourse(path, deck, state, now)?.id).toBe(checkpointId(first));
  });

  it("passes over checkpoints in express mode, to the next lesson with new cards", () => {
    expect(nextInCourse(path, deck, { ...state, express: true }, now)?.id).toBe(second.lessons[0].id);
  });

  it("passes over the item just run, for the next one after it", () => {
    const checkpoint = path.find((i) => i.id === checkpointId(first))!;
    expect(nextInCourse(path, deck, state, now, checkpoint)?.id).toBe(second.lessons[0].id);
  });
});

describe("checkpointStars", () => {
  it("counts passed checkpoints, not lessons", () => {
    const [first, second] = UNITS;
    const done = { [checkpointId(first)]: "2026-10-01", [second.lessons[0].id]: "2026-10-02" };
    expect(checkpointStars(UNITS, done)).toBe(1);
  });
});

describe("checkpointRun", () => {
  it("asks the unit's weakest cards and a few from earlier units", () => {
    // Arrange: every card learnt; the later in the deck, the more overdue, so the weakest are known in advance.
    const progress = Object.fromEntries(deck.map((c, i) => [c.id, learnt(i / 50)]));
    const unit = UNITS[3];
    const own = new Set(unit.lessons.flatMap((l) => lessonCards(l, deck)).map((c) => c.id));
    // Act
    const run = checkpointRun(unit, UNITS, deck, progress);
    // Assert
    expect(run.cards).toHaveLength(CHECKPOINT_SIZE);
    expect(run.cards.filter((c) => !own.has(c.id))).toHaveLength(CHECKPOINT_EARLIER);
    expect(run.earlier).toEqual(run.cards.filter((c) => !own.has(c.id)).map((c) => c.id));
    expect(run.story).toEqual([]);
    expect(run.steps().filter((s) => s.kind === "choose" || s.kind === "tiles")).toHaveLength(CHECKPOINT_SIZE);
  });

  it("asks the cards missed on the last try first, though they were answered a moment ago", () => {
    // Arrange: every card learnt alike; three of the unit's cards were just missed and graded Forgot.
    const unit = UNITS[3];
    const own = unit.lessons.flatMap((l) => lessonCards(l, deck));
    const missed = own.slice(-3).map((c) => c.id);
    const progress = Object.fromEntries(deck.map((c) => [c.id, learnt(1)]));
    for (const id of missed) progress[id] = grade(progress[id], 1, now);
    // Act
    const run = checkpointRun(unit, UNITS, deck, progress, missed);
    // Assert
    for (const id of missed) expect(run.cards.map((c) => c.id)).toContain(id);
  });

  it("takes only the unit's own cards in the first unit", () => {
    const progress = Object.fromEntries(deck.map((c) => [c.id, learnt(1)]));
    const own = new Set(UNITS[0].lessons.flatMap((l) => lessonCards(l, deck)).map((c) => c.id));
    expect(checkpointRun(UNITS[0], UNITS, deck, progress).cards.every((c) => own.has(c.id))).toBe(true);
  });
});

describe("skipping an unlikely card", () => {
  // The first unit's lesson on booking the test holds an unlikely card (what ID to bring).
  const unit = UNITS[0];
  const lesson = unit.lessons.find((l) => lessonCards(l, deck).some((c) => c.asked === "unlikely"))!;
  const card = lessonCards(lesson, deck).find((c) => c.asked === "unlikely")!;
  const skipped = skipCard(parseState("{}", now), card.id, now);
  const cards = studyDeck(deck, skipped.skipped);

  it("never empties a lesson: with every unlikely card skipped, each lesson still asks something", () => {
    const all = studyDeck(deck, Object.fromEntries(deck.filter((c) => c.asked === "unlikely").map((c) => [c.id, now.toISOString()])));
    for (const l of lessons) expect(lessonCards(l, all).length, l.id).toBeGreaterThan(0);
  });

  it("takes the card out of a run under way: its questions, and the count the pass mark is taken of", () => {
    // Arrange: a checkpoint of five, the skipped card among them; three of the other four right. The pass mark of five
    // is four, of four three.
    const own = unit.lessons.flatMap((l) => lessonCards(l, deck));
    const progress = Object.fromEntries(own.map((c) => [c.id, learnt(1)]));
    const run = checkpointOf(unit, [card, ...own.filter((c) => c !== card).slice(0, 4)], deck, progress);
    const firstTry = Object.fromEntries(run.cards.filter((c) => c !== card).map((c, i) => [c.id, i > 0]));
    // Act
    const left = withoutCard(run, card.id);
    // Assert
    expect(left.cards).toEqual(run.cards.filter((c) => c !== card));
    for (const step of left.steps()) expect(stepCards(step)).not.toContain(card);
    expect(isPassed(run, firstTry)).toBe(false);
    expect(isPassed(left, firstTry)).toBe(true);
  });

  it("counts the card as done in the course: its lesson isn't flagged for it and the checkpoint opens without it", () => {
    // Arrange: the unit done, every card met but the skipped one.
    const own = unit.lessons.flatMap((l) => lessonCards(l, deck)).filter((c) => c !== card);
    const state = {
      ...skipped,
      progress: Object.fromEntries(own.map((c) => [c.id, learnt(-10)])),
      lessons: Object.fromEntries(unit.lessons.map((l) => [l.id, "2026-10-01"])),
    };
    const checkpoint = coursePath(UNITS).find((i) => i.id === checkpointId(unit))!;
    // Act, Assert
    expect(lessonCards(lesson, cards)).not.toContain(card);
    expect(needsRefresh(lesson, cards, state, now)).toBe(false);
    expect(canOpen(checkpoint, cards, state, now)).toBe(true);
    // Restored, a card never met comes in through its lesson, like one added to a finished lesson.
    const restored = restoreCard(state, card.id, now);
    expect(needsRefresh(lesson, studyDeck(deck, restored.skipped), restored, now)).toBe(true);
  });

  it("keeps a met card out of the due count while skipped, and due once restored if its time has come", () => {
    const state = { ...skipped, progress: { [card.id]: learnt(1) } };
    expect(dueCards(cards, state.progress, now)).toEqual([]);
    expect(dueCards(studyDeck(deck, restoreCard(state, card.id, now).skipped), state.progress, now)).toEqual([card]);
  });
});
