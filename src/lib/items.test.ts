import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import { UNITS } from "../data/lessons";
import { ITEMS, itemState, itemStatus, itemUnits, unitChapter } from "./items";
import { checkpointId, lessonCards } from "./lessons";
import { grade } from "./scheduler";
import { parseState } from "./storage";

const now = new Date("2026-10-11T12:00:00");

describe("items", () => {
  it("keeps every unit inside one chapter", () => {
    for (const u of UNITS) {
      const chapters = new Set(u.lessons.flatMap((l) => lessonCards(l, deck).map((c) => c.chapter)));
      expect([...chapters], u.id).toEqual([unitChapter(u, deck)]);
    }
  });

  it("gives every unit to exactly one item", () => {
    const given = ITEMS.flatMap((i) => itemUnits(i, UNITS, deck).map((u) => u.id));
    expect(given.sort()).toEqual(UNITS.map((u) => u.id).sort());
  });

  const shield = ITEMS[0];
  const passed = Object.fromEntries(itemUnits(shield, UNITS, deck).map((u) => [checkpointId(u), "2026-10-10"]));
  const shieldCards = deck.filter((c) => c.chapter === "values" || c.chapter === "what-is-uk");

  it("is missing until every checkpoint of its chapters is passed", () => {
    const [first] = itemUnits(shield, UNITS, deck);
    const state = { ...parseState("{}", now), lessons: { [checkpointId(first)]: "2026-10-10" } };
    expect(itemState(shield, UNITS, deck, state, now)).toBe("missing");
  });

  it("shines while its cards are remembered and wears as they fade", () => {
    const progress = Object.fromEntries(shieldCards.map((c) => [c.id, grade(undefined, 3, now)]));
    const state = { ...parseState("{}", now), lessons: passed, progress };
    expect(itemState(shield, UNITS, deck, state, now)).toBe("shining");
    expect(itemState(shield, UNITS, deck, state, new Date("2026-12-31T12:00:00"))).toBe("worn");
  });

  it("reports what the item's window shows: its checkpoints, cards and due cards", () => {
    const progress = Object.fromEntries(shieldCards.map((c) => [c.id, grade(undefined, 3, now)]));
    const state = { ...parseState("{}", now), lessons: passed, progress };
    const later = new Date("2026-12-31T12:00:00");
    expect(itemStatus(shield, UNITS, deck, state, later)).toEqual({
      state: "worn",
      checkpoints: itemUnits(shield, UNITS, deck).length,
      left: 0,
      cards: shieldCards.length,
      due: shieldCards.length,
    });
  });
});
