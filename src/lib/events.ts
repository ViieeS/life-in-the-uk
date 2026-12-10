import type { StudyCard } from "../types";

/** Before 1000 BC the handbook dates only "about N years ago": those years are stored counted back from 2000. */
const YEARS_AGO_BEFORE = -1000;
/**
 * The handbook gives the first people in Britain no date, only "the Stone Age", before Britain became an island.
 * Their cards carry this year so they sort first, and it shows as the era, never as a number.
 */
const STONE_AGE = -100000;

export function formatYear(year: number): string {
  if (year === STONE_AGE) return "Stone Age";
  if (year < YEARS_AGO_BEFORE) return `${(2000 - year).toLocaleString("en-GB")} years ago`;
  return year < 0 ? `${-year} BC` : `${year}`;
}

/** One event on the timeline, with every card asking about it: cards on the same event share its label. */
export interface TimelineEvent {
  year: number;
  event: string;
  cards: StudyCard[];
}

/** The deck's dated events in order of their years, each once however many cards ask about it. */
export function timelineEvents(deck: StudyCard[]): TimelineEvent[] {
  const byKey = new Map<string, TimelineEvent>();
  for (const card of deck) {
    if (card.year === undefined || card.event === undefined) continue;
    const key = `${card.year} ${card.event}`;
    const known = byKey.get(key);
    if (known) known.cards.push(card);
    else byKey.set(key, { year: card.year, event: card.event, cards: [card] });
  }
  return [...byKey.values()].sort((a, b) => a.year - b.year);
}
