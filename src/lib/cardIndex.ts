import type { StudyCard } from "../types";

const indexes = new WeakMap<readonly StudyCard[], Map<string, StudyCard>>();

/**
 * The deck's cards by id, built once per deck array. The course screen looks up every lesson's cards on each render;
 * building the map each time cost tens of milliseconds there.
 */
export function cardsById(deck: readonly StudyCard[]): Map<string, StudyCard> {
  let index = indexes.get(deck);
  if (!index) indexes.set(deck, (index = new Map(deck.map((c) => [c.id, c]))));
  return index;
}
