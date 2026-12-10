import type { ChapterId, StudyCard, Unit } from "../types";
import { checkpointId, lessonCards } from "./lessons";
import { reviewCards, dueCards, isFading, type Progress } from "./scheduler";
import type { SavedState } from "./storage";

/**
 * One item per part of the course: a handbook chapter, the two short opening chapters sharing one. `part` names it in
 * the course list. Found by passing the checkpoint of every unit in its chapters; from then on it shows how well those
 * chapters are remembered now.
 */
export const ITEMS = [
  { id: "shield", title: "Shield", part: "Values and the UK", chapters: ["values", "what-is-uk"], blurb: "Guards what the UK stands for: its values and principles, and the nations it is made of." },
  { id: "sword", title: "Sword", part: "History", chapters: ["history"], blurb: "Carries the long story of the British Isles, from the Stone Age to today." },
  { id: "lute", title: "Lute", part: "Society", chapters: ["society"], blurb: "Plays everyday Britain: religion and customs, sport, the arts and leisure." },
  { id: "scroll", title: "Scroll", part: "Government and law", chapters: ["government"], blurb: "Records how the UK is run: Parliament, the government, the law and your role." },
] as const satisfies readonly { id: string; title: string; part: string; chapters: readonly ChapterId[]; blurb: string }[];

export type Item = (typeof ITEMS)[number];
export type ItemState = "missing" | "shining" | "worn";

/**
 * The item is worn once this share of its cards is fading (see isFading). A share, not mean recall: every due card a
 * polish clears counts, and the shine comes back once few enough are left.
 */
const WORN_SHARE = 0.1;

/** A unit's chapter: that of its first card. Units never cross chapters (lessons.test.ts checks). */
export const unitChapter = (unit: Unit, deck: StudyCard[]): ChapterId => lessonCards(unit.lessons[0], deck)[0].chapter;

export const itemUnits = (item: Item, units: Unit[], deck: StudyCard[]) =>
  units.filter((u) => (item.chapters as readonly ChapterId[]).includes(unitChapter(u, deck)));

const itemCards = (item: Item, deck: StudyCard[]) =>
  deck.filter((c) => (item.chapters as readonly ChapterId[]).includes(c.chapter));

/** Checkpoints still to pass before the item is found. */
export const checkpointsLeft = (item: Item, units: Unit[], deck: StudyCard[], lessons: SavedState["lessons"]) =>
  itemUnits(item, units, deck).filter((u) => !lessons[checkpointId(u)]).length;

export function itemState(item: Item, units: Unit[], deck: StudyCard[], state: SavedState, now: Date): ItemState {
  if (checkpointsLeft(item, units, deck, state.lessons) > 0) return "missing";
  const cards = itemCards(item, deck);
  return cards.filter((c) => isFading(state.progress[c.id], now)).length >= WORN_SHARE * cards.length ? "worn" : "shining";
}

/** What an item shows now: its state, its checkpoints (all, and still to pass), its cards, and how many are due. */
export function itemStatus(item: Item, units: Unit[], deck: StudyCard[], state: SavedState, now: Date) {
  const s = itemState(item, units, deck, state, now);
  return {
    state: s,
    checkpoints: itemUnits(item, units, deck).length,
    left: checkpointsLeft(item, units, deck, state.lessons),
    cards: itemCards(item, deck).length,
    due: s === "worn" ? dueCards(itemCards(item, deck), state.progress, now).length : 0,
  };
}

/** One polish round, short enough for a sitting: after a break a part can have hundreds of due cards. */
export const POLISH_SIZE = 20;

/** A polish: the item's due cards, the ones relearnt and most likely forgotten first, at most POLISH_SIZE. */
export const polishCards = (item: Item, deck: StudyCard[], progress: Progress, now: Date) =>
  reviewCards(itemCards(item, deck), progress, now, Math.min(POLISH_SIZE, dueCards(itemCards(item, deck), progress, now).length));
