import { describe, expect, it } from "vitest";
import { grade, RETENTION } from "./scheduler";
import { deck } from "../data/deck";
import { MOCK_HISTORY, markStudied, mockResults, parseState, recordMockScore, restoreCard, rollDay, skipCard, studyDeck, type SavedState } from "./storage";

const base: SavedState = {
  progress: {},
  day: "2026-09-28",
  streak: 3,
  lastStudyDay: "2026-09-28",
  mockScores: [],
  mockDetails: [],
  bestMock: 0,
  timeline: { right: 0, total: 0 },
  lessons: {},
  checkpointTries: {},
  sound: true,
  readAloud: false,
  hintLanguage: null,
  express: false,
  skipped: {},
  skipLog: [],
  mistakes: {},
  retention: RETENTION,
};

describe("recordMockScore", () => {
  it("keeps only the last MOCK_HISTORY scores", () => {
    const full = { ...base, mockScores: Array.from({ length: MOCK_HISTORY }, (_, i) => i) };
    const next = recordMockScore(full, { right: 24, answered: 24, recall: 0.5 }).mockScores;
    expect(next).toHaveLength(MOCK_HISTORY);
    expect(next.at(0)).toBe(1);
    expect(next.at(-1)).toBe(24);
  });

  it("keeps the best score after it leaves the history", () => {
    let state = recordMockScore(base, { right: 20, answered: 24, recall: 0.5 });
    for (let i = 0; i < MOCK_HISTORY; i++) state = recordMockScore(state, { right: 10, answered: 24, recall: 0.5 });
    expect(state.mockScores).not.toContain(20);
    expect(state.bestMock).toBe(20);
  });

  it("gives the forecast each kept test, those saved without details as answered in full", () => {
    const state = recordMockScore({ ...base, mockScores: [13, 17] }, { right: 5, answered: 6, recall: 0.4 });
    expect(state.mockScores).toEqual([13, 17, 5]);
    expect(mockResults(state)).toEqual([
      { right: 13, answered: 24 },
      { right: 17, answered: 24 },
      { right: 5, answered: 6, recall: 0.4 },
    ]);
  });
});

describe("rollDay", () => {
  it("keeps the streak the next day", () => {
    const next = rollDay(base, new Date(2026, 8, 29, 9));
    expect(next).toMatchObject({ day: "2026-09-29", streak: 3 });
  });

  it("drops the streak after a skipped day", () => {
    expect(rollDay(base, new Date(2026, 8, 30, 9)).streak).toBe(0);
  });
});

describe("markStudied", () => {
  it("counts a day once", () => {
    const now = new Date(2026, 8, 29, 9);
    const once = markStudied(rollDay(base, now), now);
    expect(markStudied(once, now).streak).toBe(4);
  });
});

describe("parseState", () => {
  it("moves due dates saved for another recall target to this one, once", () => {
    // A learnt card due today under the old 90% target: at 85% its interval is longer, so it is not due yet.
    const now = new Date(2026, 10, 9, 12);
    const learnt = grade(grade(undefined, 3, new Date(2026, 10, 1, 12)), 3, new Date(2026, 10, 3, 12));
    const card = { ...learnt, due: now };
    const saved = parseState(JSON.stringify({ ...base, retention: 0.9, progress: { "h-caesar": card } }), now);
    expect(saved.retention).toBe(RETENTION);
    expect(saved.progress["h-caesar"].due.getTime()).toBeGreaterThan(now.getTime());
    const again = parseState(JSON.stringify({ ...saved, progress: { "h-caesar": card } }), now);
    expect(again.progress["h-caesar"].due).toEqual(now);
  });

  it("drops the old local list of flagged cards", () => {
    const saved = JSON.stringify({ ...base, flagged: ["g-chartists-demand"] });
    expect(parseState(saved, new Date(2026, 8, 28, 9))).not.toHaveProperty("flagged");
  });

  it("drops the old hint ratings", () => {
    const saved = JSON.stringify({ ...base, hintVotes: { "h-caesar": { hook: { vote: -1, version: "aaa" } } } });
    expect(parseState(saved, new Date(2026, 8, 28, 9))).not.toHaveProperty("hintVotes");
  });

  it("drops the daily session's pacing, which lessons replaced", () => {
    const saved = JSON.stringify({ ...base, newPerDay: 10, newToday: 5, reviewsToday: 7 });
    const state = parseState(saved, new Date(2026, 8, 28, 9));
    for (const old of ["newPerDay", "newToday", "reviewsToday"]) expect(state).not.toHaveProperty(old);
  });

  it("takes the default for a broken field instead of breaking the app", () => {
    const saved = JSON.stringify({ ...base, lessons: null, mockScores: "12", streak: "3" });
    const state = parseState(saved, new Date(2026, 8, 28, 9));
    expect(state.lessons).toEqual({});
    expect(state.mockScores).toEqual([]);
    expect(state.streak).toBe(0);
  });

  it("refuses a file that isn't a saved state", () => {
    expect(() => parseState("[1, 2]", new Date(2026, 8, 28, 9))).toThrow();
    expect(() => parseState("not json", new Date(2026, 8, 28, 9))).toThrow();
  });

  it("drops the old on/off setting for Russian hints", () => {
    const saved = JSON.stringify({ ...base, rudeHooks: true });
    expect(parseState(saved, new Date(2026, 8, 28, 9))).not.toHaveProperty("rudeHooks");
  });

  it("keeps the Russian hint for a learner who had it before hint languages were a setting", () => {
    const { hintLanguage: _h, ...older } = base;
    expect(parseState(JSON.stringify(older), new Date(2026, 8, 28, 9)).hintLanguage).toBe("ru");
    expect(parseState(JSON.stringify(base), new Date(2026, 8, 28, 9)).hintLanguage).toBeNull();
    expect(parseState(JSON.stringify({ ...base, hintLanguage: "xx" }), new Date(2026, 8, 28, 9)).hintLanguage).toBeNull();
  });

  it("keeps sound on for a backup made before the setting existed", () => {
    const { sound: _s, ...older } = base;
    expect(parseState(JSON.stringify(older), new Date(2026, 8, 28, 9)).sound).toBe(true);
    expect(parseState(JSON.stringify({ ...base, sound: false }), new Date(2026, 8, 28, 9)).sound).toBe(false);
  });

  it("starts express mode off for a backup made before the setting existed, and keeps it on once chosen", () => {
    const { express: _e, ...older } = base;
    expect(parseState(JSON.stringify(older), new Date(2026, 8, 28, 9)).express).toBe(false);
    expect(parseState(JSON.stringify({ ...base, express: true }), new Date(2026, 8, 28, 9)).express).toBe(true);
    expect(parseState(JSON.stringify({ ...base, express: "yes" }), new Date(2026, 8, 28, 9)).express).toBe(false);
  });

  it("starts with nothing skipped for a backup made before skipping existed, and keeps when each card was skipped", () => {
    const { skipped: _s, ...older } = base;
    expect(parseState(JSON.stringify(older), new Date(2026, 8, 28, 9)).skipped).toEqual({});
    const saved = { ...base, skipped: { "h-starmer": "2026-12-01T10:00:00.000Z" } };
    expect(parseState(JSON.stringify(saved), new Date(2026, 8, 28, 9)).skipped).toEqual(saved.skipped);
  });

  it("drops a skip without its time, and moves one of a merged card to the card it was merged into", () => {
    const saved = { ...base, skipped: { "h-starmer": 5, "g-good-friday": "2026-12-01T10:00:00.000Z" } };
    expect(parseState(JSON.stringify(saved), new Date(2026, 8, 28, 9)).skipped).toEqual({ "h-good-friday": "2026-12-01T10:00:00.000Z" });
  });

  it("takes the best mock score from the history for a backup made before it was kept", () => {
    const { bestMock: _b, ...older } = { ...base, mockScores: [12, 19, 15] };
    expect(parseState(JSON.stringify(older), new Date(2026, 8, 28, 9)).bestMock).toBe(19);
  });

  it("starts practice results empty for a backup made before they were kept", () => {
    const { mockScores: _m, timeline: _t, ...older } = base;
    const restored = parseState(JSON.stringify(older), new Date(2026, 8, 28, 9));
    expect(restored).toMatchObject({ mockScores: [], timeline: { right: 0, total: 0 } });
  });

  it("revives FSRS dates from JSON", () => {
    const now = new Date(2026, 8, 28, 9);
    const card = grade(undefined, 3, now);
    const restored = parseState(JSON.stringify({ ...base, progress: { a: card } }), now);
    expect(restored.progress.a.due).toBeInstanceOf(Date);
    expect(restored.progress.a.due.getTime()).toBe(card.due.getTime());
  });

  it("carries a merged card's progress over to the card it was merged into", () => {
    // Arrange: one pair learnt only on the removed side; another learnt on both, the removed side remembered better.
    const now = new Date(2026, 8, 28, 9);
    const weak = grade(undefined, 1, now);
    const strong = grade(undefined, 4, now);
    const saved = { ...base, progress: { "h-women-vote-1918": strong, "h-women-vote-1928": strong, "g-equal-21": weak }, checkpointTries: { c: { at: "x", missed: ["g-scot-1999", "g-devolved-1999"] } } };
    // Act
    const restored = parseState(JSON.stringify(saved), now);
    // Assert
    expect(Object.keys(restored.progress).sort()).toEqual(["g-equal-21", "g-women-30"]);
    expect(restored.progress["g-equal-21"].stability).toBe(strong.stability);
    expect(restored.checkpointTries.c.missed).toEqual(["g-devolved-1999"]);
  });
});

describe("skipped cards", () => {
  const unlikely = deck.find((c) => c.asked === "unlikely")!;
  const now = new Date(2026, 11, 5, 9);

  it("records when a card was skipped, the first time only", () => {
    const once = skipCard(base, unlikely.id, now);
    expect(once.skipped).toEqual({ [unlikely.id]: now.toISOString() });
    expect(skipCard(once, unlikely.id, new Date(2026, 11, 6, 9))).toBe(once);
  });

  it("leaves a skipped card out of the study deck until it is restored", () => {
    const skipped = skipCard(base, unlikely.id, now);
    expect(studyDeck(deck, skipped.skipped)).not.toContain(unlikely);
    expect(studyDeck(deck, skipped.skipped)).toHaveLength(deck.length - 1);
    expect(studyDeck(deck, restoreCard(skipped, unlikely.id, now).skipped)).toContain(unlikely);
  });

  it("keeps a skipped card's progress, so a restored card comes back where its schedule says", () => {
    const learnt = grade(undefined, 3, now);
    const skipped = skipCard({ ...base, progress: { [unlikely.id]: learnt } }, unlikely.id, now);
    expect(restoreCard(skipped, unlikely.id, now).progress[unlikely.id]).toBe(learnt);
  });

  it("logs every skip and restore for the export, while `skipped` holds only what is skipped now", () => {
    const later = new Date(2026, 11, 6, 9);
    const again = new Date(2026, 11, 7, 9);
    const state = skipCard(restoreCard(skipCard(base, unlikely.id, now), unlikely.id, later), unlikely.id, again);
    expect(state.skipLog).toEqual([
      { id: unlikely.id, action: "skip", at: now.toISOString() },
      { id: unlikely.id, action: "restore", at: later.toISOString() },
      { id: unlikely.id, action: "skip", at: again.toISOString() },
    ]);
    expect(state.skipped).toEqual({ [unlikely.id]: again.toISOString() });
  });

  it("reads the log from a backup, dropping broken entries, and an empty one from a backup made before it existed", () => {
    const entry = { id: "h-starmer", action: "restore", at: "2026-12-01T10:00:00.000Z" };
    const saved = { ...base, skipLog: [entry, { id: "h-starmer", action: "lost", at: "x" }, 7] };
    expect(parseState(JSON.stringify(saved), now).skipLog).toEqual([entry]);
    const { skipLog: _l, ...older } = base;
    expect(parseState(JSON.stringify(older), now).skipLog).toEqual([]);
  });

  it("skips only a card still marked unlikely: a skip saved before a card was marked otherwise no longer hides it", () => {
    const asked = deck.find((c) => !c.asked)!;
    expect(studyDeck(deck, { [asked.id]: now.toISOString() })).toContain(asked);
  });
});
