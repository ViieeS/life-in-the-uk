import type { StudyCard } from "../types";
import { cardsById } from "./cardIndex";

export type Rng = () => number;

export interface Question {
  card: StudyCard;
  options: string[];
  correct: string;
}

export const EXAM_SIZE = 24;
export const PASS_MARK = 18;
export const EXAM_MINUTES = 45;

export function shuffle<T>(items: T[], rng: Rng): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** How a date answer is written, its digits blanked: "1851" and "1066" alike, "1914–1918" and "1837, aged 18" not. */
const shape = (answer: string) => answer.replace(/\d/g, "9");

/**
 * Wrong options, best first: hand-written distractors, then answers of cards it's
 * easily confused with, then same-kind answers from the same topic, chapter, deck.
 * Near-misses are what the real test uses, so they're what we train on. Other cards'
 * answers written like this one's come first: a range among single years, or "1837,
 * aged 18" among plain years, stands out without knowing the fact.
 */
function distractorsFor(card: StudyCard, deck: StudyCard[], rng: Rng): string[] {
  const byId = cardsById(deck);
  const sameKind = deck.filter((c) => c.id !== card.id && c.kind === card.kind);
  const borrowed = [
    // A confusable of another kind (a person linked to a date) would be an obviously wrong option.
    (card.confusableWith ?? [])
      .map((id) => byId.get(id))
      .filter((c): c is StudyCard => c?.kind === card.kind)
      .map((c) => c.back),
    shuffle(sameKind.filter((c) => c.topic === card.topic).map((c) => c.back), rng),
    shuffle(sameKind.filter((c) => c.chapter === card.chapter).map((c) => c.back), rng),
    shuffle(sameKind.map((c) => c.back), rng),
  ].flat();
  const alike = (o: string) => card.kind !== "date" || shape(o) === shape(card.back);
  const pools = [card.distractors ?? [], borrowed.filter(alike), borrowed.filter((o) => !alike(o))];
  const picked: string[] = [];
  const seen = new Set([card.back.toLowerCase()]);
  for (const option of pools.flat()) {
    const key = option.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    picked.push(option);
    if (picked.length === 3) break;
  }
  return picked;
}

/** The front refers to options ("Which of these…"), so it only makes sense with them shown. */
export function asksToChoose(card: StudyCard): boolean {
  return /\b(of these|of the following)\b/i.test(card.front);
}

export function makeQuestion(card: StudyCard, deck: StudyCard[], rng: Rng = Math.random): Question {
  const options = shuffle([card.back, ...distractorsFor(card, deck, rng)], rng);
  return { card, options, correct: card.back };
}

export interface ListQuestion {
  card: StudyCard;
  /** The answer's items, each a tile to pick. */
  items: string[];
  /** The items and wrong ones from the distractors, shuffled: the tiles shown. */
  pool: string[];
}

/** Wrong tiles mixed in: enough to make picking a real choice, few enough to scan at a glance. */
const LIST_WRONG_MAX = 4;

/**
 * "A, B, C and D" → its items. The last " and " splits only two short items ("Squalor and Idleness"); a longer
 * one is a phrase of its own ("look after your area and the environment"). The sentence's capital comes off the first
 * item when the others are lower case: as a tile it would mark the item that opened the right answer.
 */
export function listItems(text: string): string[] {
  const parts = text.split(/, (?:and )?/).map((x) => x.trim());
  const last = parts.at(-1)!.split(" and ");
  const short = (s: string) => s.split(" ").length <= 3;
  if (last.length === 2 && last.every(short)) parts.splice(-1, 1, ...last);
  const lower = (s: string) => /^[a-z]/.test(s);
  if (/^[A-Z][a-z]/.test(parts[0]) && parts.slice(1).every(lower)) parts[0] = parts[0][0].toLowerCase() + parts[0].slice(1);
  return parts;
}

/** How far a distractor may stray from the answer (items added plus items left out) and still be "the same list". */
const LIST_CHANGES_MAX = 3;

/**
 * A list answer asked as tiles, Duolingo style, for the cards whose four options are one long enumeration each,
 * differing in an item or two: spotting that difference across four long sentences is a reading test, not a memory
 * one. Every distractor must be such a near-copy; the items it adds are the wrong tiles. An item made only of the
 * words of one right item ("look after the environment" for "look after your area and the environment") is a part
 * of it, not plainly wrong: it is no tile, and the right item counts as kept.
 *
 * A question asking for two ("Which two places…") with a two-item answer is the test's "select TWO": its two items
 * and two wrong ones, four tiles. Its distractors are pairs, each item of which is wrong unless it is a right one.
 * Null for any other card, which stays a pick from four.
 */
export function listQuestion(card: StudyCard, rng: Rng = Math.random): ListQuestion | null {
  const words = (s: string) => s.toLowerCase().split(/\s+/);
  const items = listItems(card.back);
  const keys = items.map((i) => i.toLowerCase());
  const selectTwo = items.length === 2 && asksForTwo(card);
  if ((items.length < 3 && !selectTwo) || new Set(keys).size < items.length || !card.distractors?.length) return null;
  // The right item that `x` is or is part of, if any.
  const partOf = (x: string) => items.find((i) => words(x).every((w) => words(i).includes(w)));
  const wrong = new Set<string>();
  for (const d of card.distractors) {
    const its = listItems(d);
    const added = its.filter((x) => !partOf(x));
    const kept = new Set(its.map(partOf));
    const left = items.filter((i) => !kept.has(i));
    if (selectTwo ? its.length !== 2 : its.length < 3 || added.length + left.length > LIST_CHANGES_MAX) return null;
    for (const w of added) wrong.add(w);
  }
  if (wrong.size < 2) return null;
  return { card, items, pool: shuffle([...items, ...shuffle([...wrong], rng).slice(0, selectTwo ? 2 : LIST_WRONG_MAX)], rng) };
}

/** A question asking for exactly two answers: "Which two…", "What two…", "Name two…". */
export const asksForTwo = (card: StudyCard) => /\b(which|what|name) two\b/i.test(card.front);

/**
 * A mock test question: pick one option, or two for the test's "select TWO". A two-pick answer is the picks in option
 * order joined by PICKS_JOIN, so an answer and `correct` compare as strings either way.
 */
export interface ExamQuestion extends Question {
  picks: 1 | 2;
  /** A true-or-false question: the answer put to the learner, the options True and False. */
  claim?: string;
}

export const PICKS_JOIN = " + ";
export const joinPicks = (options: string[], picked: string[]) => options.filter((o) => picked.includes(o)).join(PICKS_JOIN);

/** Select-two questions in a mock, near the real test's share (5 of 48 questions in two published practice papers). */
const SELECT_TWO_IN_EXAM = 2;

const selectTwo = (card: StudyCard, rng: Rng) => {
  const q = listQuestion(card, rng);
  return q?.items.length === 2 ? q : null;
};

/** The question a card makes in a mock: select-two when its answer is a pair asked for as two, else a pick from four. */
export function examQuestion(card: StudyCard, deck: StudyCard[], rng: Rng = Math.random): ExamQuestion {
  const two = selectTwo(card, rng);
  if (two) return { card, options: two.pool, correct: joinPicks(two.pool, two.items), picks: 2 };
  return { ...makeQuestion(card, deck, rng), picks: 1 };
}

/** True-or-false questions in a mock, near the real test's share (9 of 48 in two published practice papers). */
const TRUE_FALSE_IN_EXAM = 5;

/**
 * A card that can be put as true or false: its question stands alone ("which of these" needs its options), its answer
 * isn't a yes or no, and it has hand-written wrong options, each checked as definitely wrong.
 */
const canBeTrueFalse = (card: StudyCard) =>
  !!card.distractors?.length && !asksToChoose(card) && !/^(yes|no)\b/i.test(card.back) && !listQuestion(card);

/** The card's question with its answer or one of its wrong options put to the learner, half the time each. */
export function trueFalseQuestion(card: StudyCard, rng: Rng = Math.random): ExamQuestion {
  const claim = rng() < 0.5 ? card.back : shuffle(card.distractors!, rng)[0];
  return { card, options: ["True", "False"], correct: claim === card.back ? "True" : "False", picks: 1, claim };
}

/**
 * A mock test: EXAM_SIZE questions drawn from the whole deck, like the real one: SELECT_TWO_IN_EXAM select-two,
 * TRUE_FALSE_IN_EXAM true-or-false, the rest a pick from four. Few cards ask for two, so those are drawn apart.
 */
export function makeExam(deck: StudyCard[], rng: Rng = Math.random): ExamQuestion[] {
  const [two, rest] = [deck.filter((c) => selectTwo(c, rng)), deck.filter((c) => !selectTwo(c, rng))];
  const twoCards = shuffle(two, rng).slice(0, SELECT_TWO_IN_EXAM);
  const others = shuffle(rest, rng).slice(0, EXAM_SIZE - twoCards.length);
  const trueFalse = new Set(others.filter(canBeTrueFalse).slice(0, TRUE_FALSE_IN_EXAM));
  const questions = [
    ...twoCards.map((c) => examQuestion(c, deck, rng)),
    ...others.map((c) => (trueFalse.has(c) ? trueFalseQuestion(c, rng) : examQuestion(c, deck, rng))),
  ];
  return shuffle(questions, rng);
}

/** `size` timeline cards with distinct years, returned in random order. */
export function pickTimeline(deck: StudyCard[], size: number, rng: Rng = Math.random): StudyCard[] {
  const byYear = new Map<number, StudyCard>();
  for (const c of shuffle(deck.filter((c) => c.year !== undefined), rng)) {
    if (!byYear.has(c.year!)) byYear.set(c.year!, c);
  }
  return [...byYear.values()].slice(0, size);
}
