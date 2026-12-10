import { describe, expect, it } from "vitest";
import { UNITS } from "../data/lessons";
import { nextRankHint, rankFor, RANKS } from "./Rank";

describe("rankFor", () => {
  it.each([
    [0, "Fool"],
    [1, "Peasant"],
    [3, "Peasant"],
    [4, "Squire"],
    [9, "Knight"],
    [23, "Loremaster"],
  ])("%i stars is %s", (stars, title) => {
    expect(rankFor(stars, true).title).toBe(title);
  });

  it("keeps the top rank for every checkpoint and a passed mock test", () => {
    expect(RANKS.at(-1)!.from).toBe(UNITS.length);
    expect(rankFor(24, true).title).toBe("Archsage");
    expect(rankFor(24, false).title).toBe("Loremaster");
  });
});

describe("nextRankHint", () => {
  it("names the next rank and the checkpoints still to pass", () => {
    expect(nextRankHint(0, false)).toBe("1 more checkpoint to Peasant");
    expect(nextRankHint(1, false)).toBe("3 more checkpoints to Squire");
  });

  it("names the mock test the top rank needs", () => {
    expect(nextRankHint(20, false)).toBe("4 more checkpoints and a mock test passed (18/24) to Archsage");
    expect(nextRankHint(20, true)).toBe("4 more checkpoints to Archsage");
    expect(nextRankHint(24, false)).toBe("Pass a mock test (18/24) to become Archsage");
  });

  it("is empty at the top rank", () => {
    expect(nextRankHint(24, true)).toBeNull();
  });
});
