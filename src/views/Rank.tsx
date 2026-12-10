import jester from "../assets/ranks/jester.webp";
import knight from "../assets/ranks/knight.webp";
import monk from "../assets/ranks/monk.webp";
import peasant from "../assets/ranks/peasant.webp";
import sage from "../assets/ranks/sage.webp";
import squire from "../assets/ranks/squire.webp";
import { EXAM_SIZE, PASS_MARK } from "../lib/quiz";

/**
 * Ranks by checkpoint stars; `from` is the fewest stars that earn the rank. The first comes with the first star and the
 * gaps then widen, so a beginner is promoted early. The last takes every unit's star and a passed mock test: the real
 * test's format is the final proof.
 */
export const RANKS = [
  { from: 0, title: "Fool", image: jester, needsMock: false },
  { from: 1, title: "Peasant", image: peasant, needsMock: false },
  { from: 4, title: "Squire", image: squire, needsMock: false },
  { from: 9, title: "Knight", image: knight, needsMock: false },
  { from: 15, title: "Loremaster", image: monk, needsMock: false },
  { from: 24, title: "Archsage", image: sage, needsMock: true },
];

export type RankLevel = (typeof RANKS)[number];

/** `mockPassed`: a mock test was ever passed (SavedState.bestMock). */
export function rankFor(stars: number, mockPassed: boolean): RankLevel {
  return RANKS.findLast((r) => stars >= r.from && (!r.needsMock || mockPassed)) ?? RANKS[0];
}

/** What the next rank takes, spelled out; `null` at the top rank. */
export function nextRankHint(stars: number, mockPassed: boolean) {
  const next = RANKS[RANKS.indexOf(rankFor(stars, mockPassed)) + 1];
  if (!next) return null;
  const left = Math.max(0, next.from - stars);
  const checkpoints = `${left} more ${left === 1 ? "checkpoint" : "checkpoints"}`;
  const mock = `a mock test passed (${PASS_MARK}/${EXAM_SIZE})`;
  if (!next.needsMock || mockPassed) return `${checkpoints} to ${next.title}`;
  return left > 0 ? `${checkpoints} and ${mock} to ${next.title}` : `Pass a mock test (${PASS_MARK}/${EXAM_SIZE}) to become ${next.title}`;
}

export function Rank({ stars, total, mockPassed, streak }: { stars: number; total: number; mockPassed: boolean; streak: number }) {
  const rank = rankFor(stars, mockPassed);
  const hint = nextRankHint(stars, mockPassed);
  return (
    <header class="rank">
      {/* The sprites share one canvas size, so the head doesn't jump when the rank changes. */}
      <img src={rank.image} width={149} height={199} alt="" />
      <h1>{rank.title}</h1>
      <p>
        ★ {stars} of {total} checkpoints · 🔥 {streak} day streak
      </p>
      {hint && <p class="next">{hint}</p>}
    </header>
  );
}

/** A new rank on a result screen: the head popping in, as at the top of Progress. */
export function Promotion({ rank }: { rank: RankLevel }) {
  return (
    <div class="promoted">
      <img src={rank.image} width={149} height={199} alt="" />
      <p class="eyebrow">New rank</p>
      <h2>{rank.title}</h2>
    </div>
  );
}
