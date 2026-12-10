import { createEmptyCard, fsrs, State, type Card, type Grade } from "ts-fsrs";
import type { StudyCard } from "../types";
import { EXAM_SIZE, PASS_MARK } from "./quiz";

export type Progress = Record<string, Card>;

/**
 * The recall a card is due at. The test needs 75%, so 85% keeps a margin. At 90% a learner with 580 cards met had 456
 * due against 316 at 85%: the extra reviews bought little and put the learner off.
 */
export const RETENTION = 0.85;

// A longer maximum interval would schedule cards past any realistic exam date.
// No learning steps: a card met in a lesson goes straight onto the schedule, back in a day or two. With FSRS's default
// steps a lesson's one answer left it "learning", due ten minutes later and forever after, so half the deck read as due.
const scheduler = fsrs({ request_retention: RETENTION, maximum_interval: 60, enable_fuzz: true, learning_steps: [] });

/** A card rated in this session comes back in the same session if it's due within this window. */
const RELEARN_WINDOW_MS = 20 * 60 * 1000;

export function grade(card: Card | undefined, rating: Grade, now: Date): Card {
  return scheduler.next(card ?? createEmptyCard(now), now, rating).card;
}

/** FSRS's estimate of the chance to recall the card now, 0–1. */
export function retrievability(card: Card, now: Date): number {
  return scheduler.get_retrievability(card, now, false);
}

/** A blind pick from four is right a quarter of the time: the guess rate before any mock test says better. */
const GUESS = 1 / 4;
/** The latest mock tests that set the guess rate: recent enough to reflect what is known now. */
const MOCKS_FOR_GUESS = 3;

/**
 * A finished mock test as the forecast reads it: right answers among those answered, and the deck's mean recall when
 * it was taken (missing on tests saved before it was kept).
 */
export interface MockResult {
  right: number;
  answered: number;
  recall?: number;
}

/** The deck's mean recall now: each card's FSRS retrievability, 0 for a card never met. */
export function deckRecall(deck: StudyCard[], progress: Progress, now: Date): number {
  return deck.reduce((sum, c) => sum + (progress[c.id] ? retrievability(progress[c.id], now) : 0), 0) / deck.length;
}

export interface ExamForecast {
  score: number;
  passChance: number;
  /** How often a card not recalled is still answered right: from the mock tests, else a blind pick (GUESS). */
  guess: number;
  /** The score with every card not met yet recalled as well as the met ones are now: what the lessons ahead add. */
  allMetScore: number;
  /** The score with every met card just reviewed (recall 1): the most reviews alone can add. */
  allReviewedScore: number;
}

/**
 * A rough forecast of a mock test taken now. A test draws its cards at random from the whole deck, so each question
 * is right with the deck's mean chance: recalled (FSRS retrievability), else answered right at the guess rate. A card
 * never met is never recalled. The score is then binomial over EXAM_SIZE questions.
 *
 * The guess rate comes from the latest mock tests where there are some: on a pick from four, elimination and general
 * knowledge beat a blind pick by far (a learner with 60% of the deck unmet scored 16/24, which a blind guess puts at
 * 12). Each test's rate is solved from share right = R + (1 − R) · guess, with R the deck's mean recall when it was
 * taken, so learning and forgetting since then still move the forecast. Only answered questions count: questions left
 * when a test is finished early were never reached and say nothing about what is known, as large tests treat them. A
 * test with under half its questions answered is left out: too few answers to read a rate from.
 */
export function examForecast(deck: StudyCard[], progress: Progress, now: Date, mocks: MockResult[] = []): ExamForecast {
  const met = deck.filter((c) => progress[c.id]);
  const metRecall = met.reduce((sum, c) => sum + retrievability(progress[c.id], now), 0);
  const recall = metRecall / deck.length;
  const rates = mocks
    .filter((m) => m.answered >= EXAM_SIZE / 2)
    .slice(-MOCKS_FOR_GUESS)
    .flatMap(({ right, answered, recall: then = recall }) => (then < 1 ? [(right / answered - then) / (1 - then)] : []));
  const guess = rates.length ? Math.min(1, Math.max(GUESS, rates.reduce((a, b) => a + b, 0) / rates.length)) : GUESS;
  const scoreAt = (r: number) => EXAM_SIZE * (r + (1 - r) * guess);
  const p = scoreAt(recall) / EXAM_SIZE;
  let passChance = 0;
  for (let k = PASS_MARK; k <= EXAM_SIZE; k++) passChance += choose(EXAM_SIZE, k) * p ** k * (1 - p) ** (EXAM_SIZE - k);
  return {
    score: EXAM_SIZE * p,
    passChance,
    guess,
    allMetScore: met.length ? scoreAt(metRecall / met.length) : EXAM_SIZE * p,
    allReviewedScore: scoreAt(met.length / deck.length),
  };
}

/** Whether new lessons would lift the forecast more than reviews could: then the lessons ahead come first. */
export const lessonsGainMore = (f: ExamForecast) => f.allMetScore - f.score > f.allReviewedScore - f.score;

/** A pass chance as words: the binomial tail is never exactly 0 or 1, so the ends read as "under 1%" and "over 99%". */
export function passChanceText(chance: number): string {
  return chance < 0.01 ? "under 1%" : chance > 0.99 ? "over 99%" : `about ${Math.round(chance * 100)}%`;
}

function choose(n: number, k: number): number {
  let r = 1;
  for (let i = 1; i <= k; i++) r = (r * (n - k + i)) / i;
  return r;
}

export function isDueInSession(card: Card, now: Date): boolean {
  return card.due.getTime() - now.getTime() <= RELEARN_WINDOW_MS;
}

/** Cards due now, the relearn window included. */
export function dueCards(deck: StudyCard[], progress: Progress, now: Date): StudyCard[] {
  return deck.filter((c) => progress[c.id] && isDueInSession(progress[c.id], now));
}

/**
 * A review round of `size` cards. Due cards first: those still being learnt or relearnt (just failed, here or in a mock
 * test), most overdue first, then the ones most likely forgotten by now. Fewer due than asked: learnt cards not due
 * yet fill the rest, most likely forgotten first; the round shows those as practice and leaves their schedule alone.
 * New cards never come here: lessons introduce them.
 */
export function reviewCards(deck: StudyCard[], progress: Progress, now: Date, size: number): StudyCard[] {
  const forgotten = (c: StudyCard) => 1 - retrievability(progress[c.id], now);
  const learning = (c: StudyCard) => progress[c.id].state !== State.Review;
  const due = dueCards(deck, progress, now).sort((a, b) =>
    learning(a) !== learning(b)
      ? Number(learning(b)) - Number(learning(a))
      : learning(a)
        ? progress[a.id].due.getTime() - progress[b.id].due.getTime()
        : forgotten(b) - forgotten(a),
  );
  const notDue = deck
    .filter((c) => progress[c.id] && !isDueInSession(progress[c.id], now))
    .sort((a, b) => forgotten(b) - forgotten(a));
  return [...due, ...notDue].slice(0, size);
}

/**
 * A known card answered right or wrong, graded the same in every mode. A miss is "Forgot" whether the card was due or
 * not: it shows the card is gone. A right answer reviews a due card ("Good") and leaves one not due yet as it is: an
 * early review would stretch its interval on a recall that only happened because the card was seen recently.
 */
export function gradeAnswer(card: Card, right: boolean, now: Date): Card {
  if (!right) return grade(card, 1, now);
  return isDueInSession(card, now) ? grade(card, 3, now) : card;
}

/** On the schedule and recalled again after its lesson: the lesson's own answer alone doesn't make a card learned. */
export function isLearned(card: Card | undefined): boolean {
  return card?.state === State.Review && card.reps >= 2;
}

/** A learnt card's due date set again for RETENTION, from its last review: for cards scheduled under another target. */
export function retarget(card: Card): Card {
  if (card.state !== State.Review || !card.last_review) return card;
  const days = scheduler.next_interval(card.stability, 0);
  return { ...card, scheduled_days: days, due: new Date(card.last_review.getTime() + days * 86_400_000) };
}

/**
 * A card saved under the old learning steps, still "learning". Answered once, in its lesson: graded again as that
 * answer would be now, at the time it was given (learning step 0 was a "Hard", a miss in the lesson; step 1 a
 * "Good"). Answered more often, so missed since: relearning, which still brings a miss back within the session; with
 * no learning steps a miss on a learning card would schedule it for tomorrow as if learnt. Any other card is returned
 * as it is, so this can run on every load.
 */
export function graduateFromLesson(card: Card): Card {
  if (card.state !== State.Learning) return card;
  if (card.reps === 1 && card.lapses === 0 && card.last_review) return grade(undefined, card.learning_steps === 0 ? 2 : 3, card.last_review);
  return { ...card, state: State.Relearning, learning_steps: 0 };
}

/** How long a card met for the first time may stay due before it counts as fading. */
const LEARNING_GRACE_MS = 24 * 60 * 60 * 1000;

/**
 * A card slipping away: due and either learnt or forgotten (relearning), or new and left due for over a day. Right
 * after a lesson its new cards are due within minutes, for a review; those aren't fading yet. A forgotten card stays
 * fading until it is answered right, so a miss never counts as a polish.
 */
export function isFading(card: Card | undefined, now: Date): boolean {
  if (!card || !isDueInSession(card, now)) return false;
  return card.state !== State.Learning || now.getTime() - card.due.getTime() > LEARNING_GRACE_MS;
}

export { State };

/** A card that has held this long (FSRS stability, days) has got over its trouble and leaves the hardest list. */
const HELD_DAYS = 21;

/**
 * The cards that give the most trouble: most "Forgot" lapses after being learned, then the highest FSRS difficulty
 * (which also rises on misses while still learning). Only cards with some trouble that don't hold yet are returned,
 * so the list shrinks as they are mastered.
 */
export function hardest(deck: StudyCard[], progress: Progress, limit: number): StudyCard[] {
  const troubled = deck.filter((c) => {
    const card = progress[c.id];
    return card && (card.lapses > 0 || card.difficulty >= 7) && card.stability < HELD_DAYS;
  });
  return troubled
    .sort((a, b) => progress[b.id].lapses - progress[a.id].lapses || progress[b.id].difficulty - progress[a.id].difficulty)
    .slice(0, limit);
}
