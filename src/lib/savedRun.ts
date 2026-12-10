import type { StudyCard } from "../types";
import { cardsById } from "./cardIndex";
import type { Step } from "./lessons";
import type { ListQuestion, Question } from "./quiz";

/** A lesson or checkpoint in progress, kept apart from the saved progress like a mock paper: it only lives until the run ends. */
const KEY = "lifeuk:run";

/** Where an open run stands: enough to bring it back after the app is reloaded or evicted in the background. */
export interface RunPlace {
  /** The run's id, which is its course item's. */
  id: string;
  /** A checkpoint picks its cards from the progress on opening, so they are kept rather than picked again. */
  cards: StudyCard[];
  /** Null while the story or a checkpoint's intro shows. */
  queue: Step[] | null;
  done: number;
  firstTry: Record<string, boolean>;
}

/** A step with its cards as ids. */
type SavedStep =
  | { kind: "choose"; question: Omit<Question, "card"> & { card: string } }
  | { kind: "tiles"; question: Omit<ListQuestion, "card"> & { card: string } }
  | { kind: "contrast"; cards: [string, string] }
  | Extract<Step, { kind: "match" | "order" }>;

interface Saved extends Omit<RunPlace, "cards" | "queue"> {
  cards: string[];
  queue: SavedStep[] | null;
}

function stepOut(step: Step): SavedStep {
  switch (step.kind) {
    case "choose":
      return { kind: "choose", question: { ...step.question, card: step.question.card.id } };
    case "tiles":
      return { kind: "tiles", question: { ...step.question, card: step.question.card.id } };
    case "contrast":
      return { kind: "contrast", cards: [step.cards[0].id, step.cards[1].id] };
    default:
      return step;
  }
}

/** The step back with its cards, or undefined if one of them has left the deck. */
function stepIn(step: SavedStep, byId: Map<string, StudyCard>): Step | undefined {
  switch (step.kind) {
    case "choose": {
      const card = byId.get(step.question.card);
      return card && { kind: "choose", question: { ...step.question, card } };
    }
    case "tiles": {
      const card = byId.get(step.question.card);
      return card && { kind: "tiles", question: { ...step.question, card } };
    }
    case "contrast": {
      const [a, b] = step.cards.map((id) => byId.get(id));
      return a && b && { kind: "contrast", cards: [a, b] };
    }
    default:
      return step;
  }
}

export function saveRun(place: RunPlace | null) {
  try {
    if (!place) return localStorage.removeItem(KEY);
    const saved: Saved = { ...place, cards: place.cards.map((c) => c.id), queue: place.queue && place.queue.map(stepOut) };
    localStorage.setItem(KEY, JSON.stringify(saved));
  } catch {
    // Storage full or blocked: the run goes on, it just won't survive a reload.
  }
}

/** The saved run, if all its cards are still in the deck. */
export function loadRun(deck: StudyCard[]): RunPlace | null {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Saved;
    const byId = cardsById(deck);
    const cards = saved.cards.map((id) => byId.get(id)).filter((c): c is StudyCard => !!c);
    const queue = saved.queue?.map((s) => stepIn(s, byId)).filter((s): s is Step => !!s) ?? null;
    if (cards.length < saved.cards.length || queue?.length !== saved.queue?.length) return null;
    return { ...saved, cards, queue };
  } catch {
    return null;
  }
}
