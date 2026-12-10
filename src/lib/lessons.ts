import type { Beat, Lesson, StudyCard, Unit } from "../types";
import { cardsById } from "./cardIndex";
import { formatYear } from "./events";
import { asksToChoose, EXAM_SIZE, listQuestion, makeQuestion, PASS_MARK, shuffle, type ListQuestion, type Question, type Rng } from "./quiz";
import { reviewCards, grade, gradeAnswer, isDueInSession, isFading, type Progress } from "./scheduler";
import { noteMistakes } from "./mistakes";
import { localDay, markStudied, type SavedState } from "./storage";

export type Step =
  | { kind: "choose"; question: Question }
  | { kind: "tiles"; question: ListQuestion }
  | { kind: "match"; pairs: [string, string][] }
  | { kind: "contrast"; cards: [StudyCard, StudyCard] }
  | { kind: "order"; items: string[]; when?: Record<string, string> };

/** A step that asks about one card and is answered right or wrong. */
export type AskStep = Extract<Step, { kind: "choose" | "tiles" }>;

/** Something run like a lesson: an optional story, then steps over its cards. Finishing it records `id` as done. */
export interface Run {
  id: string;
  kind: "lesson" | "checkpoint";
  /** The lesson's title; for a checkpoint, its unit's. */
  title: string;
  story: Beat[];
  cards: StudyCard[];
  /**
   * Cards from before this run's own part: a checkpoint's from earlier units, a lesson's due reviews. Marked when
   * asked, or they read as off topic.
   */
  earlier?: string[];
  steps: (rng?: Rng) => Step[];
}

/** A place on the course path: a lesson, or the checkpoint closing its unit. */
export type CourseItem = { kind: "lesson"; id: string; lesson: Lesson; unit: Unit } | { kind: "checkpoint"; id: string; unit: Unit };

export const checkpointId = (unit: Unit) => `${unit.id}-checkpoint`;

/** Stars earned: one per unit whose checkpoint was passed. */
export const checkpointStars = (units: Unit[], lessons: SavedState["lessons"]) => units.filter((u) => lessons[checkpointId(u)]).length;

/** Every lesson in the handbook's order, each unit closed by its checkpoint. */
export function coursePath(units: Unit[]): CourseItem[] {
  return units.flatMap((unit) => [
    ...unit.lessons.map((lesson): CourseItem => ({ kind: "lesson", id: lesson.id, lesson, unit })),
    { kind: "checkpoint", id: checkpointId(unit), unit },
  ]);
}

/** The question for one card: tiles when its options are long near-identical lists (see listQuestion), else a pick. */
export function askStep(card: StudyCard, deck: StudyCard[], rng: Rng): AskStep {
  const tiles = listQuestion(card, rng);
  return tiles ? { kind: "tiles", question: tiles } : { kind: "choose", question: makeQuestion(card, deck, rng) };
}

/**
 * The lesson's cards in `deck`. A card the study deck leaves out (a skipped one, see studyDeck) is not in the lesson:
 * the lesson counts as done without it. Every id a lesson names is in the full deck (lessons.test.ts checks).
 */
export function lessonCards(lesson: Lesson, deck: StudyCard[]): StudyCard[] {
  const byId = cardsById(deck);
  return lesson.story.flatMap((b) => b.cards.flatMap((id) => byId.get(id) ?? []));
}

/** The cards a step shows: a question's one, a pair's two; a match or an order shows labels, not cards. */
export function stepCards(step: Step): StudyCard[] {
  switch (step.kind) {
    case "choose":
    case "tiles":
      return [step.question.card];
    case "contrast":
      return step.cards;
    default:
      return [];
  }
}

/** A run with a card skipped midway: not asked again, and not counted, so the pass mark is taken of the cards left. */
export function withoutCard(run: Run, id: string): Run {
  return {
    ...run,
    cards: run.cards.filter((c) => c.id !== id),
    earlier: run.earlier?.filter((e) => e !== id),
    steps: (rng) => run.steps(rng).filter((s) => !stepCards(s).some((c) => c.id === id)),
  };
}

/**
 * Two answers that don't tell their questions apart, so a pair of them would test nothing, or mark a true answer
 * wrong: the same Yes or No ("No — linked but not part of it" for both kinds of island), or one answer's words all
 * inside the other's ("Agatha Christie" and "Dame Agatha Christie", "1944" and "6 June 1944").
 */
function answersAlike(a: string, b: string): boolean {
  const yesNo = (s: string) => /^(yes|no)\b/i.exec(s)?.[0].toLowerCase();
  if (yesNo(a) && yesNo(a) === yesNo(b)) return true;
  const words = (s: string) => new Set(s.toLowerCase().match(/[a-z0-9]+/g) ?? []);
  const [x, y] = [words(a), words(b)];
  const [small, large] = x.size <= y.size ? [x, y] : [y, x];
  return [...small].every((w) => large.has(w));
}

/**
 * Two cards easily confused with each other, for a "don't mix them up" step: a card of `cards` and one of its
 * confusables of the same kind with a different answer. The partner must already be known (`known`) or be one of
 * `cards`, so the step never teaches a card ahead of its own lesson. A "which of these" question is left out: the step
 * shows questions without options.
 */
export function contrastPair(
  cards: StudyCard[],
  deck: StudyCard[],
  known: (id: string) => boolean,
  rng: Rng,
  progress: Progress = {},
): [StudyCard, StudyCard] | null {
  const byId = cardsById(deck);
  const inRun = new Set(cards.map((c) => c.id));
  const pairs = shuffle(cards, rng).flatMap((card): [StudyCard, StudyCard][] => {
    if (asksToChoose(card)) return [];
    const partners = (card.confusableWith ?? [])
      .map((id) => byId.get(id))
      .filter(
        (p): p is StudyCard =>
          !!p && p.kind === card.kind && !asksToChoose(p) && !answersAlike(p.back, card.back) && (inRun.has(p.id) || known(p.id)),
      );
    return shuffle(partners, rng).map((p) => [card, p]);
  });
  // A pair already mixed up (MIXED_UP_LAPSES forgotten between them) is asked first, until it holds.
  const lapses = (c: StudyCard) => progress[c.id]?.lapses ?? 0;
  return pairs.find(([a, b]) => lapses(a) + lapses(b) >= MIXED_UP_LAPSES) ?? pairs[0] ?? null;
}

/** Lapses between two confusable cards that show they are being mixed up, not just forgotten. */
const MIXED_UP_LAPSES = 2;

/**
 * After the story: a question for every card, a pick from four or tiles for a long list (the test's own format, and
 * easier than recall right after the first reading), the pairs halfway, a "don't mix them up" pair when the lesson has one, the order last as the
 * recap.
 */
export function lessonSteps(lesson: Lesson, deck: StudyCard[], known: (id: string) => boolean, rng: Rng = Math.random, reviews: StudyCard[] = []): Step[] {
  const cards = lessonCards(lesson, deck);
  const choose = shuffle([...cards, ...reviews], rng).map((c) => askStep(c, deck, rng));
  const half = Math.ceil(choose.length / 2);
  const pair = contrastPair(cards, deck, known, rng);
  return [
    ...choose.slice(0, half),
    { kind: "match", pairs: lesson.match },
    ...choose.slice(half),
    ...(pair ? [{ kind: "contrast", cards: pair } as Step] : []),
    ...(lesson.order ? [{ kind: "order", items: lesson.order, when: lesson.orderWhen } as Step] : []),
  ];
}

/** The most events in a review round's order step: the Timeline round's size. */
const REVIEW_ORDER_MAX = 4;

/**
 * After a review round's own questions, the same facts in other forms, so a review is not the lesson's questions over
 * again: a "don't mix them up" pair when the round has one, and its dated cards put in order when it has three years or
 * more. Neither grades a card: each card was graded by its own question.
 */
export function reviewExtras(cards: StudyCard[], deck: StudyCard[], progress: Progress, rng: Rng = Math.random): Step[] {
  const pair = contrastPair(cards, deck, (id) => !!progress[id], rng, progress);
  const byYear = new Map<number, string>();
  for (const c of shuffle(cards, rng)) if (c.year !== undefined && c.event && !byYear.has(c.year)) byYear.set(c.year, c.event);
  const dated = [...byYear].slice(0, REVIEW_ORDER_MAX).sort(([a], [b]) => a - b);
  return [
    ...(pair ? [{ kind: "contrast", cards: pair } as Step] : []),
    ...(dated.length >= 3
      ? [{ kind: "order", items: dated.map(([, event]) => event), when: Object.fromEntries(dated.map(([year, event]) => [event, formatYear(year)])) } as Step]
      : []),
  ];
}

/**
 * A lesson, with `reviews` (see lessonReviews) asked among its own questions and graded with them: going on with
 * the course keeps what was learnt, with no lesson to go back to.
 */
export function lessonRun(lesson: Lesson, deck: StudyCard[], progress: Progress, reviews: StudyCard[] = []): Run {
  return {
    id: lesson.id,
    kind: "lesson",
    title: lesson.title,
    story: lesson.story,
    cards: [...lessonCards(lesson, deck), ...reviews],
    earlier: reviews.map((c) => c.id),
    steps: (rng) => lessonSteps(lesson, deck, (id) => !!progress[id], rng, reviews),
  };
}

/** Due cards a lesson asks along the way: few enough that the lesson stays about its own story. */
export const LESSON_REVIEWS = 3;

/** The due cards most at risk, outside `lesson`, for lessonRun's `reviews`. None in express mode: new cards only. */
export function lessonReviews(lesson: Lesson, deck: StudyCard[], state: SavedState, now: Date): StudyCard[] {
  const { progress, express } = state;
  if (express) return [];
  const own = new Set(lessonCards(lesson, deck).map((c) => c.id));
  const others = deck.filter((c) => !own.has(c.id));
  return reviewCards(others, progress, now, LESSON_REVIEWS).filter((c) => isDueInSession(progress[c.id], now));
}

/**
 * A checkpoint tests the unit, so it opens once all the unit's lessons are done and all its cards met (a card added to
 * a done lesson comes in through a refresh), and not while it waits after a failed try. A lesson is always open.
 */
export function canOpen(item: CourseItem, deck: StudyCard[], state: SavedState, now: Date): boolean {
  if (item.kind === "lesson") return true;
  const lessonsDone = item.unit.lessons.every((l) => state.lessons[l.id] && lessonCards(l, deck).every((c) => state.progress[c.id]));
  return lessonsDone && !checkpointReadyAt(state, item.id, now);
}

/**
 * The first item of `path` not done yet and open, other than `except` (the run just finished). In express mode a
 * checkpoint is passed over: it asks cards already met, and express asks only new ones. It still opens from the course.
 */
export function nextInCourse(path: CourseItem[], deck: StudyCard[], state: SavedState, now: Date, except?: CourseItem): CourseItem | undefined {
  return path.find(
    (item) => item !== except && !state.lessons[item.id] && !(state.express && item.kind === "checkpoint") && canOpen(item, deck, state, now),
  );
}

export const CHECKPOINT_SIZE = 12;
/** Of the checkpoint's questions, how many come from units before this one, so older ones stay mixed in. */
export const CHECKPOINT_EARLIER = 3;

/** How long a failed or abandoned checkpoint waits before the next try: long enough that it tests memory, not a peek. */
export const CHECKPOINT_PAUSE_MS = 4 * 60 * 60 * 1000;

/** When the checkpoint can be tried again; `null` when it can be now. */
export function checkpointReadyAt(state: SavedState, id: string, now: Date): Date | null {
  const tried = state.checkpointTries[id];
  if (!tried) return null;
  const ready = new Date(new Date(tried.at).getTime() + CHECKPOINT_PAUSE_MS);
  return ready > now ? ready : null;
}

/** A checkpoint left after at least one answer counts as a try: the answers it showed can't be used right away. */
export function abandonCheckpoint(state: SavedState, run: Run, firstTry: Record<string, boolean>, now: Date): SavedState {
  if (run.kind !== "checkpoint" || state.lessons[run.id] || Object.keys(firstTry).length === 0) return state;
  return recordTry(state, run, firstTry, now);
}

function recordTry(state: SavedState, run: Run, firstTry: Record<string, boolean>, now: Date): SavedState {
  const missed = run.cards.filter((c) => firstTry[c.id] === false).map((c) => c.id);
  return { ...state, checkpointTries: { ...state.checkpointTries, [run.id]: { at: now.toISOString(), missed } } };
}

/**
 * The unit's test: its weakest cards, plus a few from earlier units, with one "don't mix them up" pair. No story: it
 * checks what stayed. Weakest by FSRS stability, how long a card holds, not by recall this minute: a card just
 * answered recalls at 100% whether it was right or wrong. Cards missed on the last try (`missed`) come first.
 */
export function checkpointRun(unit: Unit, units: Unit[], deck: StudyCard[], progress: Progress, missed: string[] = [], rng: Rng = Math.random): Run {
  const weakest = (lessons: Lesson[], n: number) => {
    const cards = lessons.flatMap((l) => lessonCards(l, deck)).filter((c) => progress[c.id]);
    const isMissed = (c: StudyCard) => Number(missed.includes(c.id));
    return cards.sort((a, b) => isMissed(b) - isMissed(a) || progress[a.id].stability - progress[b.id].stability).slice(0, n);
  };
  const earlierLessons = units.slice(0, units.indexOf(unit)).flatMap((u) => u.lessons);
  const earlier = weakest(earlierLessons, CHECKPOINT_EARLIER);
  return checkpointOf(unit, shuffle([...weakest(unit.lessons, CHECKPOINT_SIZE - earlier.length), ...earlier], rng), deck, progress, rng);
}

/** The checkpoint over cards already picked: a run brought back after a reload keeps the ones it opened with. */
export function checkpointOf(unit: Unit, cards: StudyCard[], deck: StudyCard[], progress: Progress, rng: Rng = Math.random): Run {
  const own = new Set(unit.lessons.flatMap((l) => lessonCards(l, deck)).map((c) => c.id));
  return {
    id: checkpointId(unit),
    kind: "checkpoint",
    title: unit.title,
    story: [],
    cards,
    earlier: cards.filter((c) => !own.has(c.id)).map((c) => c.id),
    steps: (r = rng) => {
      const choose = cards.map((c) => askStep(c, deck, r));
      const pair = contrastPair(cards, deck, (id) => !!progress[id], r, progress);
      return [...choose, ...(pair ? [{ kind: "contrast", cards: pair } as Step] : [])];
    },
  };
}

/**
 * A finished lesson whose cards are fading (see isFading): at least half of them, and at least two. Going through the
 * lesson again brings back the story that ties them together, which a round of loose cards can't. Also one with a card
 * never met (added to the lesson after it was done): only a lesson brings a new card into the schedule. In express
 * mode only the latter: fading cards are a review, and reviews wait until asked for.
 */
export function needsRefresh(lesson: Lesson, deck: StudyCard[], state: SavedState, now: Date): boolean {
  if (!state.lessons[lesson.id]) return false;
  const cards = lessonCards(lesson, deck);
  if (cards.some((c) => !state.progress[c.id])) return true;
  if (state.express) return false;
  const share = fadingShare(lesson, deck, state.progress, now);
  return share >= 0.5 && share * cards.length >= 2;
}

/** The share of the lesson's cards that are fading: how badly it needs a refresh. */
export function fadingShare(lesson: Lesson, deck: StudyCard[], progress: Progress, now: Date): number {
  const cards = lessonCards(lesson, deck);
  return cards.filter((c) => isFading(progress[c.id], now)).length / cards.length;
}

/**
 * A checkpoint question's time limit: enough to read the question and every option at a learner's pace in English,
 * plus a tap per tile to pick. One flat limit would rush the long lists and leave the short questions time to
 * look the answer up. Running out counts as a miss.
 */
export function answerLimitMs(step: AskStep): number {
  const BASE_MS = 8000;
  const PER_CHAR_MS = 70;
  const PER_PICK_MS = 1500;
  const shown = step.kind === "choose" ? step.question.options : step.question.pool;
  const chars = step.question.card.front.length + shown.join("").length;
  const picks = step.kind === "tiles" ? step.question.items.length : 0;
  return Math.ceil((BASE_MS + chars * PER_CHAR_MS + picks * PER_PICK_MS) / 1000) * 1000;
}

/** First-try answers a checkpoint needs for its star: the real test's pass mark, 18 of 24. */
export const CHECKPOINT_PASS = PASS_MARK / EXAM_SIZE;

export const checkpointNeeds = (run: Run) => Math.ceil(CHECKPOINT_PASS * run.cards.length);

export const isPassed = (run: Run, firstTry: Record<string, boolean>) =>
  run.kind === "lesson" || (run.cards.length > 0 && run.cards.filter((c) => firstTry[c.id]).length >= checkpointNeeds(run));

/**
 * Grades a run's cards by the first pick. Met for the first time: joins the schedule as if learnt today, "Good" when
 * right, else "Hard", so a review asks it back soon. Already known: graded as in every mode (gradeAnswer).
 * A lesson is recorded as done; a checkpoint only when passed, which is what its star means. A failed checkpoint not
 * passed before is recorded as a try (see checkpointTries).
 */
export function finishRun(state: SavedState, run: Run, firstTry: Record<string, boolean>, now: Date): SavedState {
  const progress = { ...state.progress };
  for (const c of run.cards) {
    const card = progress[c.id];
    if (!(c.id in firstTry)) continue;
    progress[c.id] = card ? gradeAnswer(card, firstTry[c.id], now) : grade(undefined, firstTry[c.id] ? 3 : 2, now);
  }
  // A miss in a lesson counts too: the Mistakes round asks it only a day later, when the lesson is no longer fresh.
  const graded = noteMistakes({ ...state, progress }, run.cards.filter((c) => firstTry[c.id] === false).map((c) => c.id), now);
  if (isPassed(run, firstTry)) {
    const { [run.id]: _done, ...checkpointTries } = state.checkpointTries;
    return markStudied({ ...graded, lessons: { ...state.lessons, [run.id]: localDay(now) }, checkpointTries }, now);
  }
  return markStudied(state.lessons[run.id] ? graded : recordTry(graded, run, firstTry, now), now);
}
