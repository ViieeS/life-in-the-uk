import { beforeEach, describe, expect, it, vi } from "vitest";
import { deck } from "../data/deck";
import { UNITS } from "../data/lessons";
import { askStep, lessonSteps, type Step } from "./lessons";
import { loadRun, saveRun, type RunPlace } from "./savedRun";

const lesson = UNITS.flatMap((u) => u.lessons).find((l) => l.order)!;
const tiles = deck.map((c) => askStep(c, deck, () => 0.5)).find((s) => s.kind === "tiles")!;
// Every kind of step: the lesson's own picks, match and order, plus a pair and a list question from elsewhere.
const queue: Step[] = [...lessonSteps(lesson, deck, () => true, () => 0.5), { kind: "contrast", cards: [deck[0], deck[1]] }, tiles];
const place: RunPlace = { id: lesson.id, cards: deck.slice(0, 3), queue, done: 2, firstTry: { [deck[0].id]: true, [deck[1].id]: false } };

describe("saved run", () => {
  beforeEach(() => {
    const store = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => void store.set(k, v),
      removeItem: (k: string) => void store.delete(k),
    });
  });

  it("comes back as it was saved, every kind of step included", () => {
    saveRun(place);
    expect(loadRun(deck)).toEqual(place);
    expect(new Set(queue.map((s) => s.kind))).toEqual(new Set(["choose", "tiles", "match", "contrast", "order"]));
  });

  it("keeps a story or intro not started yet as no steps", () => {
    saveRun({ ...place, queue: null });
    expect(loadRun(deck)?.queue).toBeNull();
  });

  it("is dropped when a card of its steps or of the run has left the deck", () => {
    saveRun(place);
    expect(loadRun(deck.filter((c) => c.id !== tiles.question.card.id))).toBeNull();
    expect(loadRun(deck.filter((c) => c.id !== deck[2].id))).toBeNull();
  });

  it("is gone once cleared, and nothing comes from unreadable storage", () => {
    saveRun(place);
    saveRun(null);
    expect(loadRun(deck)).toBeNull();
    localStorage.setItem("lifeuk:run", "{");
    expect(loadRun(deck)).toBeNull();
  });
});
