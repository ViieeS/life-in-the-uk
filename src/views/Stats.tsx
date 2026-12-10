import { useState } from "preact/hooks";
import type { Update } from "../App";
import { HINT_LANGUAGES, retryHintPack, useHintPack, type HintLanguage } from "../lib/hintPacks";
import { polishCards, type Item } from "../lib/items";
import { checkpointStars } from "../lib/lessons";
import { EXAM_SIZE, PASS_MARK } from "../lib/quiz";
import { examForecast, hardest, isDueInSession, isLearned, lessonsGainMore, passChanceText, type ExamForecast, type Progress } from "../lib/scheduler";
import { canSpeak, speak } from "../lib/speech";
import { isSkipped, mockResults, parseState, restoreCard, type SavedState } from "../lib/storage";
import { deck as allCards } from "../data/deck";
import { UNITS } from "../data/lessons";
import { CHAPTERS, type ChapterId, type StudyCard } from "../types";
import { Icon } from "./Icon";
import { Items } from "./Items";
import { Rank } from "./Rank";
import { Review } from "./Review";
import { ScreenHead } from "./ScreenHead";

const HARDEST_SHOWN = 5;
/** One practice round: the top of the list, short enough to finish in a sitting. */
const DRILL_SIZE = 20;

export function Stats({
  deck,
  state,
  update,
  onFind,
  onImport,
}: {
  deck: StudyCard[];
  state: SavedState;
  update: Update;
  onFind: (item: Item) => void;
  /** Replaces all progress; rounds under way in other tabs belong to the old one. */
  onImport: (imported: SavedState) => void;
}) {
  const rows = (Object.keys(CHAPTERS) as ChapterId[])
    .map((ch) => {
      const cards = deck.filter((c) => c.chapter === ch);
      return {
        ch,
        total: cards.length,
        seen: cards.filter((c) => state.progress[c.id]).length,
        learned: cards.filter((c) => isLearned(state.progress[c.id])).length,
      };
    })
    .filter((r) => r.total > 0);
  const unseen = deck.filter((c) => !state.progress[c.id]).length;
  // From every card: `deck` is the study deck, which leaves them out.
  const skipped = allCards.filter((c) => isSkipped(c, state.skipped));
  const lessons = UNITS.flatMap((u) => u.lessons);
  const lessonsDone = lessons.filter((l) => state.lessons[l.id]).length;
  const now = new Date();
  // Over the deck, not all of progress: a card dropped from the deck keeps its old progress entry.
  const studied = deck.flatMap((c) => state.progress[c.id] ?? []);
  const dueNow = studied.filter((c) => isDueInSession(c, now)).length;
  const everForgot = studied.filter((c) => c.lapses > 0).length;
  const toughest = hardest(deck, state.progress, Infinity);
  const forecast = examForecast(deck, state.progress, now, mockResults(state));
  const { mockScores } = state;
  const [showAllHardest, setShowAllHardest] = useState(false);
  const [drill, setDrill] = useState<StudyCard[] | null>(null);
  // A hard card opens as a one-card round: question first, answered and graded like in a drill.
  const open = (card: StudyCard) => (setDrill([card]), scrollTo(0, 0));
  const startDrill = () => (setDrill(toughest.slice(0, DRILL_SIZE)), scrollTo(0, 0));
  const polish = (item: Item) => (setDrill(polishCards(item, deck, state.progress, new Date())), scrollTo(0, 0));

  const exportProgress = () => {
    const blob = new Blob([JSON.stringify(state)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `lifeuk-progress-${state.day}.json`;
    a.click();
  };

  // Replaces everything, so it asks first. The input is cleared, so the same file can be picked again.
  const importProgress = async (e: Event) => {
    const input = e.currentTarget as HTMLInputElement;
    const file = input.files?.[0];
    input.value = "";
    if (!file) return;
    let imported: SavedState;
    try {
      imported = parseState(await file.text(), new Date());
    } catch {
      alert("This file isn't a progress export.");
      return;
    }
    const cards = deck.filter((c) => imported.progress[c.id]).length;
    const done = lessons.filter((l) => imported.lessons[l.id]).length;
    const practice = imported.mockScores.length + imported.timeline.total;
    if (cards === 0 && done === 0 && practice === 0) return alert("This file has no progress in it.");
    if (confirm(`Replace your progress with this file? It has ${cards} cards and ${done} lessons done${imported.lastStudyDay ? `, last studied ${imported.lastStudyDay}` : ""}.`)) {
      onImport(imported);
    }
  };

  if (drill) {
    const exitLabel = showAllHardest ? "Hardest cards" : "Progress";
    return <Review deck={deck} state={state} update={update} cards={drill} exitLabel={exitLabel} onExit={() => setDrill(null)} />;
  }

  if (showAllHardest) {
    return (
      <section class="stats">
        <ScreenHead back="Progress" onBack={() => setShowAllHardest(false)} />
        <h1>Hardest cards ({toughest.length})</h1>
        <HardestList cards={toughest} progress={state.progress} onOpen={open} />
      </section>
    );
  }

  return (
    <section class="stats">
      <Rank stars={checkpointStars(UNITS, state.lessons)} total={UNITS.length} mockPassed={state.bestMock >= PASS_MARK} streak={state.streak} />
      <Items units={UNITS} deck={deck} state={state} onPolish={polish} onFind={onFind} />
      <Forecast forecast={forecast} mockScores={mockScores} bestMock={state.bestMock} />

      <div class="stat-tiles">
        <div class="stat">
          <strong>
            {lessonsDone}
            <small>/{lessons.length}</small>
          </strong>
          <span>lessons done</span>
        </div>
        <div class="stat">
          <strong>{dueNow}</strong>
          <span>due now</span>
        </div>
        <div class="stat">
          <strong>{everForgot}</strong>
          <span>forgotten once learned</span>
        </div>
      </div>

      <h2>
        <Icon name="stats" />
        By chapter
      </h2>
      <p class="legend" aria-hidden="true">
        <i class="learned" /> learned <i class="met" /> met <i /> not yet
      </p>
      <ul class="chapter-bars">
        {rows.map((r) => (
          <li>
            <span class="name">{CHAPTERS[r.ch]}</span>
            <span class="count">
              {r.learned}/{r.total}
            </span>
            <span class="bar" role="img" aria-label={`${r.learned} learned, ${r.seen} met, of ${r.total}`}>
              <span class="met" style={{ width: `${(100 * r.seen) / r.total}%` }} />
              <span class="learned" style={{ width: `${(100 * r.learned) / r.total}%` }} />
            </span>
          </li>
        ))}
      </ul>
      <p class="meta">{unseen === 0 ? "Every card met." : `${unseen} cards not met yet: lessons bring them.`}</p>
      {skipped.length > 0 && (
        <details class="skipped">
          <summary>Skipped cards ({skipped.length})</summary>
          <p class="meta">Marked unlikely on the test and skipped: out of lessons, reviews, checkpoints and mock tests. Restore one to learn it again.</p>
          <ul>
            {skipped.map((c) => (
              <li>
                <span>
                  {c.front}
                  <small>Skipped {new Date(state.skipped[c.id]).toLocaleDateString([], { day: "numeric", month: "short" })}</small>
                </span>
                <button onClick={() => update((s) => restoreCard(s, c.id, new Date()))}>Restore</button>
              </li>
            ))}
          </ul>
        </details>
      )}
      {state.timeline.total > 0 && (
        <p class="meta">
          Timeline rounds: {state.timeline.right} of {state.timeline.total} right
        </p>
      )}

      {toughest.length > 0 && (
        <>
          <h2>
            <Icon name="hardest" />
            Hardest cards
          </h2>
          <HardestList cards={toughest.slice(0, HARDEST_SHOWN)} progress={state.progress} onOpen={open} />
          <button class="primary" onClick={startDrill}>
            Practise {Math.min(toughest.length, DRILL_SIZE)} hardest
          </button>
          {toughest.length > HARDEST_SHOWN && (
            <button class="secondary" onClick={() => (setShowAllHardest(true), scrollTo(0, 0))}>
              Show all {toughest.length}
            </button>
          )}
        </>
      )}

      <h2>
        <Icon name="backup" />
        Backup
      </h2>
      <div class="choices">
        <button onClick={exportProgress}>Export</button>
        <label class="button">
          Import
          <input type="file" accept="application/json" hidden onChange={importProgress} />
        </label>
      </div>

      <h2>
        <Icon name="settings" />
        Settings
      </h2>
      <label class="setting">
        <span>
          Express mode
          <small>Short of time: lessons ask only cards you haven't met, with no reviews mixed in, and skip checkpoints. Review when you choose.</small>
        </span>
        <input type="checkbox" role="switch" checked={state.express} onChange={(e) => update((s) => ({ ...s, express: e.currentTarget.checked }))} />
      </label>
      <label class="setting">
        <span>
          Sound
          <small>A tone for right and wrong answers and at the end of a lesson</small>
        </span>
        <input type="checkbox" role="switch" checked={state.sound} onChange={(e) => update((s) => ({ ...s, sound: e.currentTarget.checked }))} />
      </label>
      {canSpeak() && (
        <label class="setting">
          <span>
            Read questions aloud
            <small>Each question and its options, as they appear. The speaker on a question reads it any time.</small>
          </span>
          <input
            type="checkbox"
            role="switch"
            checked={state.readAloud}
            onChange={(e) => {
              const on = e.currentTarget.checked;
              update((s) => ({ ...s, readAloud: on }));
              // Spoken from the tap itself, which also lets iOS read the next questions without one.
              if (on) speak("Questions will be read aloud.");
            }}
          />
        </label>
      )}
      <HintLanguageSetting chosen={state.hintLanguage} choose={(hintLanguage) => update((s) => ({ ...s, hintLanguage }))} />
    </section>
  );
}

/** Off or one hint language; the chosen pack downloads on the spot, and its row says whether it is there. */
function HintLanguageSetting({ chosen, choose }: { chosen: HintLanguage | null; choose: (l: HintLanguage | null) => void }) {
  const pack = useHintPack();
  const status = (code: HintLanguage) => {
    if (pack.status === "off" || pack.language !== code) return null;
    if (pack.status === "loading") return "Downloading…";
    if (pack.status === "ready") return "Downloaded, works offline";
    return "Couldn't download. Check your connection.";
  };
  return (
    <fieldset class="setting-group">
      <legend>
        Hint translation
        <small>Tap the translate button on a hint to read it in this language. The test itself is in English.</small>
      </legend>
      <label class="setting">
        <span>Off</span>
        <input type="radio" name="hint-language" checked={chosen === null} onChange={() => choose(null)} />
      </label>
      {HINT_LANGUAGES.map((l) => (
        <label class="setting">
          <span>
            <span lang={l.code}>{l.name}</span>
            <small>
              {l.english}
              {status(l.code) && ` · ${status(l.code)}`}
            </small>
          </span>
          <input type="radio" name="hint-language" checked={chosen === l.code} onChange={() => choose(l.code)} />
        </label>
      ))}
      {pack.status === "failed" && (
        <button class="retry" onClick={retryHintPack}>
          Try again
        </button>
      )}
    </fieldset>
  );
}

/**
 * The forecast on the test's own scale, 0 to EXAM_SIZE: the pass zone shaded from PASS_MARK, the forecast as a marker,
 * each mock test as a dot, the latest darkest. The method stays behind a tap.
 */
function Forecast({ forecast, mockScores, bestMock }: { forecast: ExamForecast; mockScores: number[]; bestMock: number }) {
  const at = (score: number) => `${(100 * score) / EXAM_SIZE}%`;
  const passed = mockScores.filter((s) => s >= PASS_MARK).length;
  const lessonsAhead = lessonsGainMore(forecast) && Math.round(forecast.allMetScore) > Math.round(forecast.score);
  return (
    <div class="forecast">
      <div class="forecast-head">
        <Icon name="forecast" />
        <strong>
          ~{Math.round(forecast.score)}
          <small>/{EXAM_SIZE}</small>
        </strong>
        <span>
          if the test were today
          <br />
          pass chance <b>{passChanceText(forecast.passChance)}</b>
        </span>
      </div>
      <div class="scale" role="img" aria-label={`Forecast ${Math.round(forecast.score)} of ${EXAM_SIZE}; pass mark ${PASS_MARK}; mock tests ${mockScores.join(", ") || "none"}`}>
        <span class="pass-zone" style={{ left: at(PASS_MARK) }}>
          <small>pass {PASS_MARK}</small>
        </span>
        {mockScores.map((s, i) => (
          <span class="mock" style={{ left: at(s), opacity: 0.35 + (0.65 * (i + 1)) / mockScores.length }} />
        ))}
        {lessonsAhead && <span class="goal" style={{ left: at(forecast.allMetScore) }} />}
        <span class="you" style={{ left: at(forecast.score) }} />
      </div>
      <div class="scale-ends" aria-hidden="true">
        <small>0</small>
        <small>{EXAM_SIZE}</small>
      </div>
      <p>
        {mockScores.length === 0
          ? "Dots will show your mock tests."
          : `● Mock tests: last ${mockScores.at(-1)}, best ever ${bestMock}, passed ${passed} of the last ${mockScores.length}`}
      </p>
      {lessonsAhead && (
        <p>
          ○ Every lesson done, remembered as well as today's: ~{Math.round(forecast.allMetScore)}/{EXAM_SIZE}. Reviews alone
          reach ~{Math.round(forecast.allReviewedScore)}: new lessons add the most.
        </p>
      )}
      <details>
        <summary>How it's counted</summary>
        Each card counts by how well you remember it now. A card you don't recall, or haven't met, still scores at your
        guess rate: {Math.round(forecast.guess * 100)}%, {mockScores.length ? "from your latest mock tests" : "a blind pick from four until a mock test shows yours"}.
      </details>
    </div>
  );
}

function HardestList({
  cards,
  progress,
  onOpen,
}: {
  cards: StudyCard[];
  progress: Progress;
  onOpen: (card: StudyCard) => void;
}) {
  return (
    <ul class="hardest">
      {cards.map((c) => (
        <li>
          <button onClick={() => onOpen(c)}>
            <span>{c.front}</span>
            {progress[c.id].lapses > 0 && (
              <small title="Forgotten after being learned">
                {progress[c.id].lapses}×<span class="visually-hidden"> forgotten after being learned</span>
              </small>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}
