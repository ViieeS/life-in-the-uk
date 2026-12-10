import { useState } from "preact/hooks";
import type { Update } from "../App";
import { deck as allCards } from "../data/deck";
import { UNITS } from "../data/lessons";
import { checkpointStars } from "../lib/lessons";
import { MISTAKES_ROUND, mistakesRound } from "../lib/mistakes";
import { EXAM_MINUTES, EXAM_SIZE, PASS_MARK } from "../lib/quiz";
import { examForecast } from "../lib/scheduler";
import { mockResults, type SavedState } from "../lib/storage";
import type { StudyCard } from "../types";
import { Icon } from "./Icon";
import { MockExam } from "./MockExam";
import { Review } from "./Review";

/**
 * Test practice, apart from the course: the pass chance on top, a mock test, and the Mistakes round. A mistake waits a
 * day before it is asked (lib/mistakes), so the round tests what stayed, not what was just seen.
 */
export function Practice({ deck, state, update, visible }: { deck: StudyCard[]; state: SavedState; update: Update; visible: boolean }) {
  const [round, setRound] = useState<{ cards: StudyCard[]; id: number } | null>(null);
  // A mock test in progress, or one whose results weren't looked at yet, stays mounted on another tab; an idle one doesn't.
  const [examActive, setExamActive] = useState(false);

  if (round) {
    return <Review key={round.id} deck={deck} state={state} update={update} cards={round.cards} exitLabel="Practice" mistakes onExit={() => setRound(null)} />;
  }
  if (!visible && !examActive) return null;

  const hub = (startMock: () => void) => {
    const now = new Date();
    const chance = examForecast(deck, state.progress, now, mockResults(state)).passChance;
    const mistakes = mistakesRound(deck, state.mistakes, now);
    const total = deck.filter((c) => c.id in state.mistakes).length;
    const stars = checkpointStars(UNITS, state.lessons);
    const percent = chance < 0.01 ? "<1" : chance > 0.99 ? ">99" : String(Math.round(chance * 100));
    return (
      <section class="practice">
        <h1>Practice</h1>
        <figure class="readiness" role="img" aria-label={`Pass chance ${percent}%`}>
          <svg viewBox="0 0 120 120" aria-hidden="true">
            <circle class="track" cx="60" cy="60" r="52" pathLength="100" />
            {/* Under 1% the rounded cap alone would show as a stray dot. */}
            {chance >= 0.01 && <circle class="fill" cx="60" cy="60" r="52" pathLength="100" stroke-dasharray={`${chance * 100} 100`} />}
          </svg>
          <strong aria-hidden="true">{percent}%</strong>
          <figcaption aria-hidden="true">Pass chance now</figcaption>
        </figure>
        <div class="practice-rows">
          <button onClick={startMock}>
            <Icon name="exam" />
            <span>
              <strong>Mock test</strong>
              <small>
                {EXAM_SIZE} questions · {EXAM_MINUTES} minutes · pass is {PASS_MARK}
              </small>
            </span>
            <span class="chevron" aria-hidden="true">›</span>
          </button>
          <button
            class={mistakes.recommended ? "recommended" : ""}
            disabled={!total}
            onClick={() => (setRound((prev) => ({ cards: mistakes.cards, id: (prev?.id ?? 0) + 1 })), scrollTo(0, 0))}
          >
            <Icon name="mistakes" />
            <span>
              <strong>Mistakes{mistakes.recommended && <em> · time to try them</em>}</strong>
              <small>
                {!total
                  ? "Wrong answers collect here"
                  : mistakes.recommended
                    ? `${mistakes.cards.length} wrong answers, none of them fresh`
                    : `${total} to try again · best once ${MISTAKES_ROUND} are a day old (${mistakes.ripe} now)`}
              </small>
            </span>
            <span class="chevron" aria-hidden="true">›</span>
          </button>
        </div>
        <p class="meta">
          A mock test draws from all {deck.length} cards, including ones you haven't studied yet{deck.length < allCards.length ? ", but not the ones you skipped" : ""}.
          Change any answer until you finish. The clock keeps running in another tab or app.
        </p>
        {state.bestMock < PASS_MARK && (
          <p class="meta">{stars >= UNITS.length ? "Pass it to become Archsage, the top rank." : "Archsage, the top rank, takes every checkpoint star and one passed mock test."}</p>
        )}
        <p class="meta">Mistakes is best once a wrong answer is a day old: then the round checks what stayed with you, not what you just saw.</p>
      </section>
    );
  };

  return <MockExam deck={deck} state={state} update={update} visible={visible} onActiveChange={setExamActive} idle={hub} />;
}
