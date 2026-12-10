export const CHAPTERS = {
  values: "Values and principles of the UK",
  "what-is-uk": "What is the UK?",
  history: "A long and illustrious history",
  society: "A modern, thriving society",
  government: "The UK government, the law and your role",
} as const;

export type ChapterId = keyof typeof CHAPTERS;

/** What the answer is; quiz distractors are drawn from other cards of the same kind. */
export type Kind = "date" | "person" | "number" | "place" | "concept";

export type CardScene = "battle" | "intrigue" | "crown" | "law" | "vote" | "arts";

/** An image hotlinked from Wikimedia; `title` is the Wikipedia article the image leads. */
export interface Picture {
  title: string;
  src: string;
}

export interface StudyCard {
  id: string;
  chapter: ChapterId;
  topic: string;
  kind: Kind;
  front: string;
  /** Short enough to be a multiple-choice option. */
  back: string;
  /** Mnemonic or link to something already known; shown after the answer. */
  hook: string;
  /** Timeline placement: sortable year (negative = BC) and a short event label. Set together. */
  year?: number;
  event?: string;
  /** Wrong options for the quiz; required for `concept` cards, whose answers don't mix. */
  distractors?: string[];
  confusableWith?: string[];
  // Context shown under the revealed answer. Not handbook facts: captions name what is shown, not what the exam asks.
  /** Map search queries, embedded one at a time. */
  map?: string[];
  /** A photo of the place, keyed by its `map` query; shown in the map's corner while that place is on the map. */
  mapPhotos?: Record<string, Picture>;
  /** Images hotlinked from Wikimedia. */
  look?: Picture[];
  /** Free recordings hotlinked from Wikimedia Commons; `page` is the file page that carries the licence. */
  audio?: { title: string; src: string; page: string }[];
  /** Recordings of works with no free recording, embedded from YouTube; `video` is the 11-character video id. */
  listen?: { title: string; video: string }[];
  /** The animation a right answer may play, where the card's topic doesn't give the right one (lib/scenes). */
  scene?: CardScene;
  /**
   * How practice tests ask this fact, from two practice-question banks (2 588 questions); absent: asked directly.
   * `nearby`: only the topic or a neighbouring fact is asked. `unseen`: in the handbook, never asked in either bank.
   * `unlikely`: not in the official handbook, or a phone number; the learner may skip it. A sample, not the test itself:
   * `unseen` is not skippable for that reason.
   */
  asked?: "nearby" | "unseen" | "unlikely";
  /** Section of the official handbook (3rd edition). */
  ref: string;
  status: "draft" | "checked";
}

/**
 * One step of a lesson's story. Written for the app in its own words, never handbook text, and like a hook it may
 * only restate handbook facts. `**…**` marks the words the questions ask for.
 */
export interface Beat {
  /** Date or era the beat sits at, when the handbook gives one. */
  when?: string;
  text: string;
  /** The cards this beat introduces; a lesson's cards are those of its beats. */
  cards: string[];
}

/** A block of cards learnt together: the story that links them first, then exercises over them. */
export interface Lesson {
  id: string;
  title: string;
  story: Beat[];
  /** Short label pairs for the "match the pairs" exercise. */
  match: [string, string][];
  /** Labels oldest first, for the "put in order" exercise; only an order the handbook states or dates. */
  order?: string[];
  /** The handbook's date of an `order` label, shown once the order is checked; a label the handbook doesn't date has none. */
  orderWhen?: Record<string, string>;
}

export interface Unit {
  id: string;
  title: string;
  lessons: Lesson[];
}
