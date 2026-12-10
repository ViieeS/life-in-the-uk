import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import { UNITS } from "../data/lessons";
import { finishRun, lessonRun } from "./lessons";
import { clearMistake, MISTAKE_RIPE_MS, MISTAKES_ROUND, mistakesRound, noteMistakes } from "./mistakes";
import { parseState } from "./storage";

const now = new Date(2026, 11, 10, 12);
const ago = (ms: number) => new Date(now.getTime() - ms);
const empty = () => parseState("{}", now);

describe("mistakes", () => {
  it("asks the oldest misses first, at most a round's worth, and opens below the threshold", () => {
    // Arrange: two fresh misses, then one ripe miss noted earlier.
    const state = noteMistakes(noteMistakes(empty(), [deck[0].id, deck[1].id], now), [deck[2].id], ago(MISTAKE_RIPE_MS));
    // Act
    const round = mistakesRound(deck, state.mistakes, now);
    // Assert
    expect(round.cards.map((c) => c.id)).toEqual([deck[2].id, deck[0].id, deck[1].id]);
    expect(round.ripe).toBe(1);
    expect(round.recommended).toBe(false);
  });

  it("recommends the round once a round's worth of misses is a day old", () => {
    const ripe = deck.slice(0, MISTAKES_ROUND).map((c) => c.id);
    const fresh = noteMistakes(empty(), ripe, ago(MISTAKE_RIPE_MS - 1));
    const old = noteMistakes(empty(), ripe, ago(MISTAKE_RIPE_MS));
    expect(mistakesRound(deck, fresh.mistakes, now).recommended).toBe(false);
    expect(mistakesRound(deck, old.mistakes, now).recommended).toBe(true);
    expect(mistakesRound(deck, noteMistakes(old, [deck[MISTAKES_ROUND].id], now).mistakes, now).cards).toHaveLength(MISTAKES_ROUND);
  });

  it("leaves out cards no longer in the study deck, and clears a card answered right", () => {
    const state = noteMistakes(empty(), [deck[0].id, deck[1].id], ago(MISTAKE_RIPE_MS));
    expect(mistakesRound(deck.slice(1), state.mistakes, now).cards.map((c) => c.id)).toEqual([deck[1].id]);
    expect(Object.keys(clearMistake(state, deck[0].id).mistakes)).toEqual([deck[1].id]);
  });

  it("notes a lesson's first-try misses", () => {
    const lesson = UNITS[0].lessons[0];
    const run = lessonRun(lesson, deck, {});
    const [missed, ...right] = run.cards;
    const firstTry = Object.fromEntries([[missed.id, false], ...right.map((c) => [c.id, true])]);
    expect(Object.keys(finishRun(empty(), run, firstTry, now).mistakes)).toEqual([missed.id]);
  });

  it("survives a save and keeps only well-formed entries", () => {
    const saved = parseState(JSON.stringify({ mistakes: { [deck[0].id]: now.toISOString(), [deck[1].id]: 5 } }), now);
    expect(saved.mistakes).toEqual({ [deck[0].id]: now.toISOString() });
  });
});
