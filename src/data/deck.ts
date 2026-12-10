import type { StudyCard } from "../types";

// One JSON file per handbook chapter; order inside a file is the order its new cards are introduced.
const files = import.meta.glob<StudyCard[]>("./*.json", { eager: true, import: "default" });

/**
 * Chapters interleaved in proportion to their size, each keeping its own order:
 * every day's new cards mix topics (as the test does), and history still unrolls chronologically.
 */
export const deck: StudyCard[] = Object.values(files)
  .flatMap((cards) => cards.map((card, i) => ({ card, at: (i + 0.5) / cards.length })))
  .sort((a, b) => a.at - b.at)
  .map(({ card }) => card);
