import type { StudyCard } from "../types";
import { EXAM_SIZE } from "./quiz";
import type { SavedState } from "./storage";

/** A miss ripens this long before it counts toward the round: right after it, the answer is still in short-term memory. */
export const MISTAKE_RIPE_MS = 24 * 60 * 60 * 1000;
/** Ripe mistakes that make the round recommended, and the most a round asks: a mock test's worth. */
export const MISTAKES_ROUND = EXAM_SIZE;

/** Records wrong answers, each stamped `now`: a card missed again waits a full day again. */
export function noteMistakes(state: SavedState, ids: string[], now: Date): SavedState {
  if (!ids.length) return state;
  const at = now.toISOString();
  return { ...state, mistakes: { ...state.mistakes, ...Object.fromEntries(ids.map((id) => [id, at])) } };
}

/** A right answer in the Mistakes round: the card is no longer a mistake. */
export function clearMistake(state: SavedState, id: string): SavedState {
  if (!(id in state.mistakes)) return state;
  const { [id]: _cleared, ...mistakes } = state.mistakes;
  return { ...state, mistakes };
}

/**
 * The Mistakes round on `deck` (so not skipped cards): the oldest misses first, at most MISTAKES_ROUND. It opens at any
 * count; `recommended` once MISTAKES_ROUND of them are ripe, so the round is full and none was just seen.
 */
export function mistakesRound(deck: StudyCard[], mistakes: SavedState["mistakes"], now: Date): { cards: StudyCard[]; ripe: number; recommended: boolean } {
  const at = (c: StudyCard) => Date.parse(mistakes[c.id]);
  const all = deck.filter((c) => c.id in mistakes).sort((a, b) => at(a) - at(b));
  const ripe = all.filter((c) => now.getTime() - at(c) >= MISTAKE_RIPE_MS).length;
  return { cards: all.slice(0, MISTAKES_ROUND), ripe, recommended: ripe >= MISTAKES_ROUND };
}
