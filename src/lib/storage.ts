import type { Card } from "ts-fsrs";
import type { StudyCard } from "../types";
import { isHintLanguage, type HintLanguage } from "./hintPacks";
import { EXAM_SIZE } from "./quiz";
import { graduateFromLesson, retarget, RETENTION, type MockResult, type Progress } from "./scheduler";

const KEY = "lifeuk:v1";

export interface SavedState {
  progress: Progress;
  /** Local calendar day (YYYY-MM-DD) the streak was last checked on. */
  day: string;
  streak: number;
  /** Last day with a finished session; the streak breaks if a day is skipped. */
  lastStudyDay: string | null;
  /** Scores of the last finished mock tests, oldest first, at most MOCK_HISTORY. */
  mockScores: number[];
  /**
   * What the forecast reads from each of those tests, aligned with the end of mockScores: tests saved before it was
   * kept have none. See MockResult.
   */
  mockDetails: Required<MockResult>[];
  /** The best mock test score ever, kept past MOCK_HISTORY: the last rank needs a pass, and a rank never falls. */
  bestMock: number;
  /** Timeline rounds over all sessions. */
  timeline: { right: number; total: number };
  /** Finished lessons: lesson id → local day it was last finished. A checkpoint is here once passed. */
  lessons: Record<string, string>;
  /**
   * A checkpoint failed or left after an answer, until it is passed: when (ISO time), and the cards missed then. The
   * next try waits CHECKPOINT_PAUSE and asks those cards again, so it tests what stayed, not what was just seen.
   */
  checkpointTries: Record<string, { at: string; missed: string[] }>;
  /** The answer and lesson-end sounds; on by default. */
  sound: boolean;
  /** Questions read aloud as they appear; off by default. The speaker button reads one either way. */
  readAloud: boolean;
  /** The language the hint can switch to (Progress → Settings), or null for English only. */
  hintLanguage: HintLanguage | null;
  /**
   * Express mode (Progress → Settings), for a learner short of time: the course asks only cards not met yet, and
   * reviews wait until asked for. Answers are graded as always, so turning it off leaves a true schedule.
   */
  express: boolean;
  /**
   * Cards marked `unlikely` the learner skipped: card id → when (ISO time). Kept in the export for a later look at what
   * gets skipped. See studyDeck.
   */
  skipped: Record<string, string>;
  /** Every skip and restore, oldest first, never pruned by a restore: the export shows what was skipped and taken back. */
  skipLog: SkipEvent[];
  /**
   * Wrong answers anywhere: card id → when the card was last answered wrong (ISO time). A card leaves only on a right
   * answer in the Mistakes round (lib/mistakes).
   */
  mistakes: Record<string, string>;
  /** The recall target the saved due dates were set for: a save from another target is rescheduled once, on load. */
  retention: number;
}

export interface SkipEvent {
  id: string;
  action: "skip" | "restore";
  /** ISO time. */
  at: string;
}

export const MOCK_HISTORY = 10;

/** A finished mock test. Its score counts unanswered questions as wrong, like the real test; the forecast doesn't. */
export function recordMockScore(state: SavedState, mock: Required<MockResult>): SavedState {
  return {
    ...state,
    mockScores: [...state.mockScores, mock.right].slice(-MOCK_HISTORY),
    mockDetails: [...state.mockDetails, mock].slice(-MOCK_HISTORY),
    bestMock: Math.max(state.bestMock, mock.right),
  };
}

/** The kept mock tests, oldest first, as the forecast reads them. A test saved without details was taken as answered in full. */
export function mockResults(state: SavedState): MockResult[] {
  const details = state.mockDetails.slice(-state.mockScores.length);
  const offset = state.mockScores.length - details.length;
  return state.mockScores.map((score, i) => details[i - offset] ?? { right: score, answered: EXAM_SIZE });
}

export function localDay(d: Date): string {
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

function empty(now: Date): SavedState {
  return {
    progress: {},
    day: localDay(now),
    streak: 0,
    lastStudyDay: null,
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
}

/**
 * The deck the app teaches and counts: every card but those skipped. Only a card still marked `unlikely` stays out, so
 * a skip saved before a card was marked otherwise can't hide a fact the test asks. A skipped card keeps its progress:
 * restored, it comes back where its schedule stands.
 */
export function studyDeck(deck: StudyCard[], skipped: SavedState["skipped"]): StudyCard[] {
  return deck.filter((c) => !isSkipped(c, skipped));
}

export const isSkipped = (card: StudyCard, skipped: SavedState["skipped"]) => card.asked === "unlikely" && card.id in skipped;

/** Skipped once: a second skip keeps the first time. */
export function skipCard(state: SavedState, id: string, now: Date): SavedState {
  if (id in state.skipped) return state;
  const at = now.toISOString();
  return { ...state, skipped: { ...state.skipped, [id]: at }, skipLog: [...state.skipLog, { id, action: "skip", at }] };
}

export function restoreCard(state: SavedState, id: string, now: Date): SavedState {
  if (!(id in state.skipped)) return state;
  const { [id]: _restored, ...skipped } = state.skipped;
  return { ...state, skipped, skipLog: [...state.skipLog, { id, action: "restore", at: now.toISOString() }] };
}

const isSkipEvent = (e: unknown): e is SkipEvent => {
  const { id, action, at } = (e ?? {}) as Partial<SkipEvent>;
  return typeof id === "string" && (action === "skip" || action === "restore") && typeof at === "string";
};

/** A saved value has the default's shape: same type, array or not, and null only where the default is null. */
function fits(value: unknown, fallback: unknown): boolean {
  if (fallback === null) return value === null || typeof value === "string";
  return value !== null && typeof value === typeof fallback && Array.isArray(value) === Array.isArray(fallback);
}

// JSON turns Date into string; FSRS needs Date back.
function reviveCard(raw: Card): Card {
  return {
    ...raw,
    due: new Date(raw.due),
    last_review: raw.last_review ? new Date(raw.last_review) : undefined,
  };
}

/** Cards merged into a duplicate that asked the same thing: removed id → kept id, so their progress carries over. */
export const MERGED_CARDS: Record<string, string> = {
  "h-women-vote-1918": "g-women-30",
  "h-women-vote-1928": "g-equal-21",
  "g-good-friday": "h-good-friday",
  "g-eec-1957": "h-eec-founded",
  "g-scot-1999": "g-devolved-1999",
};

/**
 * Reads a saved state or an imported backup. Only the keys the app keeps are read, each only in its expected shape:
 * a missing or broken one (a hand-edited or foreign file) takes its default instead of breaking the app. Keys dropped
 * over time are ignored that way: `flagged` (flags go to GitHub issues), `rudeHooks` (now `hintLanguage`),
 * `newPerDay`, `newToday` and `reviewsToday` (lessons pace new cards now), `hintVotes` (the ratings went unused).
 * Throws on text that isn't JSON or isn't an object.
 */
export function parseState(json: string, now: Date): SavedState {
  const parsed: unknown = JSON.parse(json);
  if (typeof parsed !== "object" || parsed === null || Array.isArray(parsed)) throw new Error("not a saved state");
  const defaults = empty(now);
  const raw = Object.fromEntries(
    Object.entries(parsed).filter(([key, value]) => key in defaults && fits(value, defaults[key as keyof SavedState])),
  ) as Partial<SavedState>;
  const progress: Progress = {};
  for (const [id, card] of Object.entries(raw.progress ?? {})) {
    const into = MERGED_CARDS[id] ?? id;
    const revived = graduateFromLesson(reviveCard(card));
    // Both halves of a merged pair learnt: the better-remembered one stays.
    if (!progress[into] || revived.stability > progress[into].stability) progress[into] = revived;
  }
  // Saved before `retention` existed, or under another target: due dates set for it, once.
  if (raw.retention !== RETENTION) for (const id of Object.keys(progress)) progress[id] = retarget(progress[id]);
  const checkpointTries = Object.fromEntries(
    Object.entries(raw.checkpointTries ?? {}).map(([id, t]) => [
      id,
      Array.isArray(t?.missed) ? { ...t, missed: [...new Set(t.missed.map((c) => MERGED_CARDS[c] ?? c))] } : t,
    ]),
  );
  const skipped = Object.fromEntries(
    Object.entries(raw.skipped ?? {}).flatMap(([id, at]) => (typeof at === "string" ? [[MERGED_CARDS[id] ?? id, at] as const] : [])),
  );
  const mistakes = Object.fromEntries(
    Object.entries(raw.mistakes ?? {}).flatMap(([id, at]) => (typeof at === "string" ? [[MERGED_CARDS[id] ?? id, at] as const] : [])),
  );
  const skipLog = (raw.skipLog ?? []).filter(isSkipEvent).map((e) => ({ ...e, id: MERGED_CARDS[e.id] ?? e.id }));
  // Saved before `bestMock` existed: the best of the scores kept is the best known.
  const bestMock = raw.bestMock ?? Math.max(0, ...(raw.mockScores ?? []));
  // Saved before hint languages were a setting: those learners had the Russian hint, so they keep it. A new install
  // starts with English only.
  const hintLanguage = !("hintLanguage" in parsed) ? "ru" : isHintLanguage(raw.hintLanguage) ? raw.hintLanguage : null;
  return rollDay({ ...defaults, ...raw, progress, checkpointTries, skipped, skipLog, mistakes, bestMock, hintLanguage, retention: RETENTION }, now);
}

/** On a new day, drops the streak if yesterday was skipped. */
export function rollDay(state: SavedState, now: Date): SavedState {
  const today = localDay(now);
  if (state.day === today) return state;
  const yesterday = localDay(new Date(now.getFullYear(), now.getMonth(), now.getDate() - 1));
  const kept = state.lastStudyDay === today || state.lastStudyDay === yesterday;
  return { ...state, day: today, streak: kept ? state.streak : 0 };
}

export function markStudied(state: SavedState, now: Date): SavedState {
  const today = localDay(now);
  if (state.lastStudyDay === today) return state;
  return { ...state, lastStudyDay: today, streak: state.streak + 1 };
}

export function load(now: Date): SavedState {
  const json = localStorage.getItem(KEY);
  return json ? parseState(json, now) : empty(now);
}

export function save(state: SavedState): void {
  localStorage.setItem(KEY, JSON.stringify(state));
}
