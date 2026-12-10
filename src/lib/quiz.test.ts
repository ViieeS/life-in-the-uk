import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import { asksToChoose, EXAM_SIZE, joinPicks, listItems, listQuestion, makeExam, makeQuestion, pickTimeline, PICKS_JOIN } from "./quiz";


function seeded(seed: number) {
  return () => {
    seed = (seed * 1103515245 + 12345) % 2 ** 31;
    return seed / 2 ** 31;
  };
}

describe("makeQuestion", () => {
  it.each(deck.map((c) => [c.id, c] as const))("%s has 4 distinct options including the answer", (_, card) => {
    // Arrange
    const rng = seeded(card.id.length);

    // Act
    const q = makeQuestion(card, deck, rng);

    // Assert
    expect(q.options).toContain(card.back);
    expect(q.options).toHaveLength(4);
    expect(new Set(q.options.map((o) => o.toLowerCase())).size).toBe(4);
  });

  it("prefers confusable answers as distractors", () => {
    // Arrange: the 1707 union card lists the 1801 union as its near-miss
    const card = deck.find((c) => c.id === "h-act-of-union-1707")!;

    // Act
    const q = makeQuestion(card, deck, seeded(1));

    // Assert
    expect(q.options).toContain("1801");
  });

  it.each([
    ["h-great-exhibition", /^\d{4}$/],
    ["h-ww1", /^\d{4}–\d{4}$/],
  ])("%s gets dates written like its answer", (id, written) => {
    // Arrange: a plain year once drew "1837, aged 18", a range drew plain years (#44, #48)
    const card = deck.find((c) => c.id === id)!;

    // Act
    const options = [1, 2, 3, 4, 5].flatMap((seed) => makeQuestion(card, deck, seeded(seed)).options);

    // Assert
    expect(options.filter((o) => !written.test(o))).toEqual([]);
  });
});

describe("makeExam", () => {
  it("draws EXAM_SIZE distinct cards", () => {
    const exam = makeExam(deck, seeded(7));
    expect(exam).toHaveLength(EXAM_SIZE);
    expect(new Set(exam.map((q) => q.card.id)).size).toBe(EXAM_SIZE);
  });

  it("asks five true-or-false questions, each putting the card's answer or one of its own wrong options", () => {
    const truth = makeExam(deck, seeded(7)).filter((q) => q.claim !== undefined);
    expect(truth).toHaveLength(5);
    for (const q of truth) {
      expect(q.options).toEqual(["True", "False"]);
      expect(q.correct).toBe(q.claim === q.card.back ? "True" : "False");
      expect([q.card.back, ...(q.card.distractors ?? [])]).toContain(q.claim);
      expect(asksToChoose(q.card)).toBe(false);
    }
  });

  it("asks two select-two questions, each right with exactly its two options picked", () => {
    const two = makeExam(deck, seeded(7)).filter((q) => q.picks === 2);
    expect(two).toHaveLength(2);
    for (const q of two) {
      expect(q.options).toHaveLength(4);
      expect(q.correct.split(PICKS_JOIN).sort()).toEqual(listItems(q.card.back).sort());
      expect(joinPicks(q.options, [...q.correct.split(PICKS_JOIN)].reverse())).toBe(q.correct);
    }
  });
});

describe("pickTimeline", () => {
  it("returns events with distinct years", () => {
    const round = pickTimeline(deck, 4, seeded(3));
    expect(round).toHaveLength(4);
    expect(new Set(round.map((c) => c.year)).size).toBe(4);
  });
});

describe("listItems", () => {
  it("splits a short last pair on 'and', a longer phrase not", () => {
    expect(listItems("Want, Disease, Ignorance, Squalor and Idleness")).toEqual(["Want", "Disease", "Ignorance", "Squalor", "Idleness"]);
    expect(listItems("treat others fairly, look after your area and the environment")).toEqual(["treat others fairly", "look after your area and the environment"]);
  });

  it("drops the sentence's capital when the other items are lower case", () => {
    expect(listItems("Freedom of speech, a right to a fair trial")).toEqual(["freedom of speech", "a right to a fair trial"]);
  });
});

describe("listQuestion", () => {
  const card = (id: string) => deck.find((c) => c.id === id)!;

  it("turns the coins into tiles, with the distractors' wrong coins mixed in", () => {
    const q = listQuestion(card("s-coins"))!;
    expect(q.items).toEqual(["1p", "2p", "5p", "10p", "20p", "50p", "£1", "£2"]);
    expect(q.pool.filter((t) => !q.items.includes(t)).sort()).toEqual(["25p", "£5"]);
  });

  it("asks a 'which two' card as select-two: its two items and two wrong ones, like the test", () => {
    const q = listQuestion(card("h-roses-houses"))!;
    expect(q.items).toEqual(["Lancaster (red rose)", "York (white rose)"]);
    expect(q.pool).toHaveLength(4);
    // Two of the wrong pairs' items, each a house with the wrong rose or a house that didn't fight the war.
    const wrong = q.pool.filter((t) => !q.items.includes(t));
    expect(wrong).toHaveLength(2);
    for (const t of wrong) expect(["Lancaster (white rose)", "York (red rose)", "Tudor (red rose)", "Stuart (white rose)", "Tudor (white rose)"]).toContain(t);
  });

  it("leaves a two-item answer to a question that doesn't ask for two as a pick from four", () => {
    expect(deck.filter((c) => listItems(c.back).length === 2 && !/\btwo\b/i.test(c.front)).every((c) => listQuestion(c) === null)).toBe(true);
  });

  it("asks the six EEC founders as tiles, a country at a time", () => {
    const q = listQuestion(card("h-eec-six"))!;
    expect(q.items).toEqual(["West Germany", "France", "Belgium", "Italy", "Luxembourg", "the Netherlands"]);
    expect(q.pool.filter((t) => !q.items.includes(t)).sort()).toEqual(["Denmark", "Spain", "The UK"]);
  });

  it("asks the 2015–2024 prime ministers as tiles, each one to pick", () => {
    const q = listQuestion(card("h-pms-2015-2024"))!;
    expect(q.items).toEqual(["David Cameron", "Theresa May", "Boris Johnson", "Liz Truss", "Rishi Sunak"]);
    expect(q.pool.filter((t) => !q.items.includes(t)).sort()).toEqual(["Keir Starmer", "Margaret Thatcher", "Tony Blair"]);
  });

  it("never offers part of a right item as a wrong tile", () => {
    // "look after the environment" and "respect others' rights" are shortened right items in the distractors.
    const q = listQuestion(card("v-responsibilities-list"))!;
    const wrong = q.pool.filter((t) => !q.items.includes(t));
    expect(wrong).not.toContain("look after the environment");
    expect(wrong).not.toContain("respect others' rights");
    expect(wrong).toContain("vote in every election");
  });

  it("leaves a card whose options aren't near-identical lists as a pick from four", () => {
    expect(listQuestion(card("h-caesar"))).toBeNull();
    expect(listQuestion(card("g-crown-court"))).toBeNull();
  });

  it("makes every wrong tile in the deck plainly not part of the answer", () => {
    for (const c of deck) {
      const q = listQuestion(c);
      if (!q) continue;
      const words = (s: string) => s.toLowerCase().split(/\s+/);
      for (const w of q.pool.filter((t) => !q.items.includes(t)))
        expect(q.items.some((i) => words(w).every((x) => words(i).includes(x))), `${c.id}: ${w}`).toBe(false);
    }
  });
});
