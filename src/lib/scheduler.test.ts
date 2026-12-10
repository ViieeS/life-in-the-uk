import { describe, expect, it } from "vitest";
import type { StudyCard } from "../types";
import { State, reviewCards, examForecast, grade, gradeAnswer, graduateFromLesson, hardest, isDueInSession, isFading, isLearned, lessonsGainMore } from "./scheduler";

const card = (id: string, topic = "t") => ({ id, topic }) as StudyCard;

describe("reviewCards", () => {
  const now = new Date(2026, 9, 20, 12);
  // A learnt card last reviewed `days` ago and due `dueIn` days from now (negative: overdue).
  const learnt = (days: number, dueIn: number) => {
    const at = new Date(now.getTime() - days * 86_400_000);
    return { ...grade(undefined, 3, at), state: State.Review, stability: 1, last_review: at, due: new Date(now.getTime() + dueIn * 86_400_000) };
  };

  it("takes a card failed moments ago first, then the due cards most likely forgotten", () => {
    // Arrange: one card just failed (as a mock-test miss is), two overdue cards learnt 10 and 30 days ago.
    const progress = { missed: grade(learnt(5, 0), 1, now), d10: learnt(10, -9), d30: learnt(30, -29) };
    // Act
    const blitz = reviewCards([card("d10"), card("d30"), card("missed")], progress, now, 3);
    // Assert
    expect(blitz.map((c) => c.id)).toEqual(["missed", "d30", "d10"]);
  });

  it("fills a blitz larger than the due pile with learnt cards, most likely forgotten first, and never with new ones", () => {
    const progress = { due: learnt(5, -1), soon: learnt(6, 1), later: learnt(1, 20) };
    const blitz = reviewCards([card("new"), card("later"), card("soon"), card("due")], progress, now, 10);
    expect(blitz.map((c) => c.id)).toEqual(["due", "soon", "later"]);
  });

  it("stops at the size asked for", () => {
    const progress = { a: learnt(5, -1), b: learnt(6, -2), c: learnt(7, -3) };
    expect(reviewCards([card("a"), card("b"), card("c")], progress, now, 2)).toHaveLength(2);
  });
});

describe("gradeAnswer", () => {
  const now = new Date(2026, 9, 20, 12);
  const notDue = { ...grade(undefined, 3, new Date(2026, 9, 18, 12)), state: State.Review, due: new Date(2026, 9, 25, 12) };
  const due = { ...notDue, due: new Date(2026, 9, 19, 12) };

  it("grades a miss as Forgot, due or not", () => {
    expect(gradeAnswer(notDue, false, now)).toEqual(grade(notDue, 1, now));
    expect(gradeAnswer(due, false, now)).toEqual(grade(due, 1, now));
  });

  it("reviews a due card answered right and leaves one not due yet as it is", () => {
    expect(gradeAnswer(due, true, now)).toEqual(grade(due, 3, now));
    expect(gradeAnswer(notDue, true, now)).toBe(notDue);
  });
});

describe("isFading", () => {
  const now = new Date(2026, 9, 20, 12);
  const hours = (h: number) => new Date(now.getTime() + h * 3_600_000);
  const base = grade(undefined, 3, hours(-48));

  it("counts a learnt card once it is due", () => {
    expect(isFading({ ...base, state: State.Review, due: hours(-1) }, now)).toBe(true);
    expect(isFading({ ...base, state: State.Review, due: hours(24) }, now)).toBe(false);
  });

  it("gives a new card a day before it counts", () => {
    expect(isFading({ ...base, state: State.Learning, due: hours(-1) }, now)).toBe(false);
    expect(isFading({ ...base, state: State.Learning, due: hours(-30) }, now)).toBe(true);
    expect(isFading(undefined, now)).toBe(false);
  });

  it("keeps a forgotten card fading until it is answered right", () => {
    // A card learnt through FSRS itself (two Goods), now due; hand-set fields would schedule a miss differently.
    const learnt = grade(grade(undefined, 3, hours(-200)), 3, hours(-190));
    const missed = gradeAnswer({ ...learnt, due: hours(-1) }, false, now);
    expect(missed.state).toBe(State.Relearning);
    expect(isFading(missed, now)).toBe(true);
  });
});

describe("hardest", () => {
  it("ranks by lapses, then difficulty, and skips easy cards", () => {
    // Arrange: hand-set FSRS fields, since only lapses and difficulty matter for the ranking.
    const now = new Date(2026, 9, 1, 12);
    const base = grade(undefined, 3, now);
    const progress = {
      easy: { ...base, lapses: 0, difficulty: 3 },
      tough: { ...base, lapses: 0, difficulty: 9 },
      lapsed: { ...base, lapses: 2, difficulty: 5 },
    };
    // Act
    const result = hardest([card("easy"), card("tough"), card("lapsed"), card("unseen")], progress, 10);
    // Assert
    expect(result.map((c) => c.id)).toEqual(["lapsed", "tough"]);
  });

  it("drops a card once it holds again", () => {
    const base = grade(undefined, 3, new Date(2026, 9, 1, 12));
    const progress = { mastered: { ...base, lapses: 1, difficulty: 7.3, stability: 30 } };
    expect(hardest([card("mastered")], progress, 10)).toEqual([]);
  });
});

describe("examForecast", () => {
  const deck = Array.from({ length: 40 }, (_, i) => ({ id: `c${i}` }) as StudyCard);
  const now = new Date(2026, 9, 7, 12);

  it("counts every card never met as a guess", () => {
    const { score, passChance } = examForecast(deck, {}, now);
    expect(score).toBeCloseTo(6);
    expect(passChance).toBeLessThan(0.001);
  });

  it("takes the guess rate from the latest mock tests: 16/24 with nothing met is a guess of 2 in 3", () => {
    const { score, guess } = examForecast(deck, {}, now, [4, 15, 16, 17].map((right) => ({ right, answered: 24, recall: 0 })));
    expect(guess).toBeCloseTo(2 / 3);
    expect(score).toBeCloseTo(16);
  });

  it("weighs lessons ahead against reviews: half the deck unmet gains more from lessons than from reviews", () => {
    const progress = Object.fromEntries(deck.slice(0, 20).map((c) => [c.id, grade(undefined, 3, now)]));
    const f = examForecast(deck, progress, now);
    expect(f.allMetScore).toBeGreaterThan(23.9);
    expect(f.allReviewedScore).toBeCloseTo(15);
    expect(lessonsGainMore(f)).toBe(true);
    const all = Object.fromEntries(deck.map((c) => [c.id, grade(undefined, 3, now)]));
    expect(lessonsGainMore(examForecast(deck, all, now))).toBe(false);
  });

  it("reads the guess rate against the recall a mock was taken with, so learning since then still counts", () => {
    // 16/24 with nothing met: a guess rate of 2 in 3. Half the deck learnt since: half recalled, the rest at 2 in 3.
    const half = Object.fromEntries(deck.slice(0, 20).map((c) => [c.id, grade(undefined, 3, now)]));
    expect(examForecast(deck, half, now, [{ right: 16, answered: 24, recall: 0 }]).score).toBeCloseTo(20, 0);
    // A test saved before its recall was kept is read against today's.
    expect(examForecast(deck, {}, now, [{ right: 16, answered: 24 }]).score).toBeCloseTo(16);
  });

  it("reads only answered questions, and leaves out a test with under half of them answered", () => {
    // Finished early: 8 of 12 answered right is the same 2 in 3 as 16 of 24; the 12 never reached say nothing.
    expect(examForecast(deck, {}, now, [{ right: 8, answered: 12, recall: 0 }]).guess).toBeCloseTo(2 / 3);
    expect(examForecast(deck, {}, now, [{ right: 16, answered: 24, recall: 0 }, { right: 0, answered: 1, recall: 0 }]).guess).toBeCloseTo(2 / 3);
  });

  it("never puts the guess rate below a blind pick, however low the mocks", () => {
    expect(examForecast(deck, {}, now, [{ right: 2, answered: 24, recall: 0 }]).guess).toBe(1 / 4);
  });

  it("forecasts a near-certain pass when every card was just reviewed", () => {
    const progress = Object.fromEntries(deck.map((c) => [c.id, grade(undefined, 3, now)]));
    const { score, passChance } = examForecast(deck, progress, now);
    expect(score).toBeGreaterThan(23.9);
    expect(passChance).toBeGreaterThan(0.99);
  });
});

describe("cards met in a lesson", () => {
  const now = new Date(2026, 10, 9, 12);
  const DAY = 86_400_000;
  // A card saved under the old FSRS learning steps, a day after its lesson: "learning", due 10 minutes after it.
  const stuck = (step: number) => ({ ...grade(undefined, 3, now), state: State.Learning, reps: 1, lapses: 0, learning_steps: step, last_review: new Date(now.getTime() - DAY), due: new Date(now.getTime() - DAY + 600_000) });

  it("go straight onto the schedule: back in a day or two, not due today, not yet learned", () => {
    const right = grade(undefined, 3, now);
    expect(right.state).toBe(State.Review);
    expect(right.due.getTime() - now.getTime()).toBeGreaterThan(DAY / 2);
    expect(isLearned(right)).toBe(false);
    expect(isLearned(gradeAnswer(right, true, right.due))).toBe(true);
  });

  it("left learning by the old steps are graduated as their lesson answer, and only once", () => {
    const right = graduateFromLesson(stuck(1));
    expect(right.state).toBe(State.Review);
    expect(right.due.getTime()).toBeGreaterThan(now.getTime());
    expect(graduateFromLesson(stuck(0)).stability).toBeLessThan(right.stability);
    expect(graduateFromLesson(right)).toBe(right);
  });

  it("left learning after more answers relearn: a miss comes back within the session, not as learnt", () => {
    const retried = graduateFromLesson({ ...stuck(0), reps: 3 });
    expect(retried.state).toBe(State.Relearning);
    const missed = gradeAnswer(retried, false, now);
    expect(isDueInSession(missed, now)).toBe(true);
    expect(isLearned(missed)).toBe(false);
  });
});
