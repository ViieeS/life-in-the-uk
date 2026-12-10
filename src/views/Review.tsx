import { useEffect, useMemo, useState } from "preact/hooks";
import type { Update } from "../App";
import { UNITS } from "../data/lessons";
import { askStep, reviewExtras } from "../lib/lessons";
import { clearMistake, noteMistakes } from "../lib/mistakes";
import { gradeAnswer, isDueInSession } from "../lib/scheduler";
import { markStudied, skipCard, type SavedState } from "../lib/storage";
import type { StudyCard } from "../types";
import { ItemChanges, itemSnapshot } from "./Items";
import { Choose, Contrast, Order, Tiles } from "./Lesson";
import { ScreenHead } from "./ScreenHead";

/** A card due again in the session comes back after this many other cards, not immediately. */
const REQUEUE_GAP = 4;
const DAY_MS = 24 * 60 * 60 * 1000;

/** When the round's cards are due again, as the round's reward: "They come back in 3–12 days". */
function comeBack(cards: StudyCard[], state: SavedState, now: Date): string | null {
  const days = cards.flatMap((c) => (state.progress[c.id] ? [Math.max(1, Math.round((state.progress[c.id].due.getTime() - now.getTime()) / DAY_MS))] : []));
  if (!days.length) return null;
  const [low, high] = [Math.min(...days), Math.max(...days)];
  const span = low === high ? `${low}` : `${low}–${high}`;
  return `${cards.length === 1 ? "It comes" : "They come"} back in ${span} ${high === 1 ? "day" : "days"}`;
}

/** A round over `cards`, each asked as in the lessons (askStep: a pick or tiles), so the answer grades itself (gradeAnswer). */
export function Review({
  deck,
  state,
  update,
  cards,
  exitLabel,
  onExit,
  mistakes = false,
}: {
  deck: StudyCard[];
  state: SavedState;
  update: Update;
  cards: StudyCard[];
  /** Where leaving the round goes, as the back link names it. */
  exitLabel: string;
  onExit: () => void;
  /** The Mistakes round: a first-try right answer clears the card's mistake (lib/mistakes). */
  mistakes?: boolean;
}) {
  const [queue, setQueue] = useState(cards);
  const [itemsBefore] = useState(() => itemSnapshot(UNITS, deck, state));
  // Counts cards shown. A card picked wrong comes back as a fresh question with its options shuffled anew.
  const [shown, setShown] = useState(0);
  const card = queue[0];
  const step = useMemo(() => (card ? askStep(card, deck, Math.random) : null), [shown]);
  // Cards skipped in this round (AskedMark): out of its queue, its extras and its count.
  const [skipped, setSkipped] = useState<string[]>([]);
  const kept = cards.filter((c) => !skipped.includes(c.id));
  // Over the progress at the start: the pair's partner must be known before the round, like in a lesson.
  const [startProgress] = useState(state.progress);
  const extras = useMemo(() => reviewExtras(kept, deck, startProgress), [skipped]);
  const [extrasDone, setExtrasDone] = useState(0);
  // Cards missed in this round: right later in the same round, a card is still a mistake, asked again in a day.
  const [missed, setMissed] = useState<string[]>([]);
  // Every card starts at the top: the last one may have been scrolled down to its hint.
  useEffect(() => {
    if (shown) scrollTo(0, 0);
  }, [shown]);

  const onAnswered = (right: boolean) => {
    const now = new Date();
    const rest = queue.slice(1);
    const before = state.progress[card.id];
    // A Mistakes round can hold a card missed in a mock test before its lesson: lessons bring it into the schedule.
    const after = before ? gradeAnswer(before, right, now) : before;
    // A miss, or a card still being learnt, is due again within the session: it comes back in this round.
    if (after && after !== before && isDueInSession(after, now)) rest.splice(Math.min(REQUEUE_GAP, rest.length), 0, card);
    if (!right) setMissed((m) => [...m, card.id]);
    const mistake = !right ? "note" : mistakes && !missed.includes(card.id) ? "clear" : null;
    if (after !== before || mistake || rest.length === 0) {
      update((s) => {
        const graded = after && after !== before ? { ...s, progress: { ...s.progress, [card.id]: after } } : s;
        const changed = mistake === "note" ? noteMistakes(graded, [card.id], now) : mistake === "clear" ? clearMistake(graded, card.id) : graded;
        return rest.length === 0 ? markStudied(changed, now) : changed;
      });
    }
    setQueue(rest);
    setShown((n) => n + 1);
  };
  // Not graded: the card leaves the round and every later one.
  const onSkip = () => {
    const now = new Date();
    const rest = queue.filter((c) => c.id !== card.id);
    update((s) => {
      const changed = skipCard(s, card.id, now);
      return rest.length === 0 ? markStudied(changed, now) : changed;
    });
    setSkipped((s) => [...s, card.id]);
    setQueue(rest);
    setShown((n) => n + 1);
  };

  const extra = !card ? extras[extrasDone] : undefined;
  if (extra) {
    const next = () => (setExtrasDone((n) => n + 1), scrollTo(0, 0));
    return (
      <section class="review">
        <ScreenHead back={exitLabel} onBack={onExit}>
          <p class="meta">The same facts, another way</p>
        </ScreenHead>
        {extra.kind === "contrast" ? (
          <Contrast key={extrasDone} cards={extra.cards} onDone={next} />
        ) : extra.kind === "order" ? (
          <Order key={extrasDone} items={extra.items} when={extra.when} onDone={next} />
        ) : null}
      </section>
    );
  }

  if (!card || !step) {
    const back = comeBack(kept, state, new Date());
    return (
      <section class="done">
        <h1>✓ Done</h1>
        <p>{kept.length} {kept.length === 1 ? "card" : "cards"}</p>
        {back && <p>{back}</p>}
        {skipped.length > 0 && <p class="meta">Skipped cards wait in Progress, to bring back any time.</p>}
        <ItemChanges before={itemsBefore} units={UNITS} deck={deck} state={state} />
        <p class="streak">🔥 {state.streak} day streak</p>
        <button class="primary" onClick={onExit}>
          Back to {exitLabel}
        </button>
      </section>
    );
  }

  return (
    <section class="review">
      <ScreenHead back={exitLabel} onBack={onExit}>
        <p class="meta">
          {queue.length} left{mistakes ? "" : isDueInSession(state.progress[card.id], new Date()) ? " · due" : " · not due yet"}
        </p>
      </ScreenHead>
      {step.kind === "tiles" ? (
        <Tiles key={shown} question={step.question} onDone={onAnswered} onSkip={onSkip} />
      ) : (
        <Choose key={shown} question={step.question} onDone={onAnswered} onSkip={onSkip} />
      )}
    </section>
  );
}
