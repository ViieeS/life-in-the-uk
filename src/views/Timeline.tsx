import { useState } from "preact/hooks";
import type { Update } from "../App";
import { formatYear } from "../lib/events";
import { pickTimeline } from "../lib/quiz";
import { markStudied, type SavedState } from "../lib/storage";
import type { StudyCard } from "../types";
import { OrderResult } from "./Lesson";
import { ScreenHead } from "./ScreenHead";

const ROUND_SIZE = 4;

/**
 * Order events by tapping them oldest first; builds the one mental line history hangs on. Picked events move to
 * the top in the order chosen, a tap on one puts it back, and the round is scored only on Check.
 */
export function Timeline({
  deck,
  state,
  update,
  onExit,
}: {
  deck: StudyCard[];
  state: SavedState;
  update: Update;
  onExit: () => void;
}) {
  const seen = deck.filter((c) => c.year !== undefined && state.progress[c.id]);
  // Until enough events are studied, practise on the whole timeline.
  const pool = seen.length >= ROUND_SIZE * 2 ? seen : deck;
  const [round, setRound] = useState(() => pickTimeline(pool, ROUND_SIZE));
  const [picked, setPicked] = useState<StudyCard[]>([]);
  const [score, setScore] = useState({ right: 0, total: 0 });
  const [finished, setFinished] = useState(false);

  const correct = [...round].sort((a, b) => a.year! - b.year!);
  const allRight = picked.every((c, i) => c.id === correct[i].id);
  const unpicked = round.filter((c) => !picked.some((p) => p.id === c.id));

  const toggle = (card: StudyCard) =>
    setPicked((p) => (p.some((c) => c.id === card.id) ? p.filter((c) => c.id !== card.id) : [...p, card]));

  const check = () => {
    setFinished(true);
    const add = (s: { right: number; total: number }) => ({ right: s.right + (allRight ? 1 : 0), total: s.total + 1 });
    setScore(add);
    update((s) => markStudied({ ...s, timeline: add(s.timeline) }, new Date()));
  };

  const nextRound = () => {
    setRound(pickTimeline(pool, ROUND_SIZE));
    setPicked([]);
    setFinished(false);
  };

  return (
    <section class="timeline">
      <ScreenHead back="Timeline" onBack={onExit}>
        <p class="meta">
          Tap the events oldest first · {score.right}/{score.total} rounds right
        </p>
      </ScreenHead>
      {!finished ? (
        <>
          <div class="events">
            {[...picked, ...unpicked].map((c) => {
              const pos = picked.indexOf(c);
              return (
                <button key={c.id} class={pos >= 0 ? "event chosen" : "event"} onClick={() => toggle(c)}>
                  {pos >= 0 && <span class="pos">{pos + 1}</span>}
                  {c.event}
                </button>
              );
            })}
          </div>
          <button class="primary" disabled={unpicked.length > 0} onClick={check}>
            Check
          </button>
        </>
      ) : (
        <>
          <h2>{allRight ? "✓ Right order" : "✗ Correct order:"}</h2>
          <OrderResult
            rows={correct.map((c) => ({
              content: (
                <>
                  <strong>{formatYear(c.year!)}</strong> {c.event}
                </>
              ),
              place: picked.findIndex((p) => p.id === c.id),
              hint: <small>{c.hook}</small>,
            }))}
          />
          <button class="primary" onClick={nextRound}>
            Next round
          </button>
        </>
      )}
    </section>
  );
}
