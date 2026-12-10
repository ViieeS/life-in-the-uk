import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import { formatYear, timelineEvents } from "./events";

describe("timelineEvents", () => {
  const events = timelineEvents(deck);

  it("shows an event once, with every card that asks about it (#60)", () => {
    const www = events.filter((e) => e.year === 1990);
    expect(www).toHaveLength(1);
    expect(www[0].cards.map((c) => c.id).sort()).toEqual(["h-inv-www", "h-www-first"]);
  });

  it("starts with the first people in the Stone Age, then dates as the handbook does", () => {
    expect(events[0].cards.map((c) => c.id)).toEqual(["h-hunter-gatherers"]);
    expect(events.slice(0, 4).map((e) => formatYear(e.year))).toEqual(["Stone Age", "10,000 years ago", "6,000 years ago", "4,000 years ago"]);
    expect(formatYear(-55)).toBe("55 BC");
  });

  it("runs oldest first and loses no dated card", () => {
    expect(events.map((e) => e.year)).toEqual([...events.map((e) => e.year)].sort((a, b) => a - b));
    expect(events.flatMap((e) => e.cards)).toHaveLength(deck.filter((c) => c.year !== undefined).length);
  });
});
