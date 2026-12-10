import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Update } from "../App";
import { deck } from "../data/deck";
import { UNITS } from "../data/lessons";
import { explainedIn, type Term } from "../lib/glossary";
import { checkpointsLeft, ITEMS, itemState, type Item, type ItemState } from "../lib/items";
import {
  abandonCheckpoint,
  answerLimitMs,
  askStep,
  CHECKPOINT_PAUSE_MS,
  CHECKPOINT_SIZE,
  checkpointNeeds,
  checkpointStars,
  finishRun,
  isPassed,
  stepCards,
  withoutCard,
  type AskStep,
  type CourseItem,
  type Run,
  type Step,
} from "../lib/lessons";
import { PASS_MARK, shuffle, type ListQuestion, type Question } from "../lib/quiz";
import { answerSound, SCENE_IMAGES, scenePacer, type Scene, type ScenePacer } from "../lib/scenes";
import { finishSound, playSound } from "../lib/sound";
import { spokenQuestion } from "../lib/speech";
import { saveRun, type RunPlace } from "../lib/savedRun";
import { skipCard, studyDeck, type SavedState } from "../lib/storage";
import type { Beat, StudyCard } from "../types";
import { AskedMark, AskedNote, Hint, Media } from "./CardFace";
import { FlagCard } from "./FlagCard";
import { ReadAloud } from "./ReadAloud";
import { itemImage } from "./Items";
import { Modal } from "./Modal";
import { nextRankHint, Promotion, rankFor, type RankLevel } from "./Rank";
import { withTerms } from "./Term";

/** How long the last matched pair stays on screen before the lesson moves on by itself. */
const MATCHED_PAUSE_MS = 700;
/** A card picked wrong comes back after this many other steps. */
const REQUEUE_GAP = 3;

/**
 * Where a run brought back after a reload goes on. A checkpoint's open question was left for another app on the way
 * out, so it is set aside as onSetAside does: it comes back later as a new question, not counted.
 */
function resumeAt(run: Run, place: RunPlace): Pick<RunPlace, "queue" | "done"> {
  const [head, ...rest] = place.queue ?? [];
  if (run.kind !== "checkpoint" || !head || (head.kind !== "choose" && head.kind !== "tiles")) return place;
  rest.splice(Math.min(REQUEUE_GAP, rest.length), 0, askStep(head.question.card, deck, Math.random));
  return { queue: rest, done: place.done + 1 };
}

/**
 * The story first (a checkpoint has none), then the steps; a card picked wrong comes back a few steps later. The run
 * is saved at every step (saveRun), so it survives the app being closed. Leaving midway keeps nothing, except that a
 * checkpoint left after an answer counts as a try (abandonCheckpoint).
 */
export function LessonRun({
  run: opened,
  resume,
  state,
  update,
  next,
  onOpen,
  onExit,
}: {
  run: Run;
  /** The saved place of this run, when it is brought back after a reload. */
  resume?: RunPlace;
  state: SavedState;
  update: Update;
  next: CourseItem | undefined;
  onOpen: (item: CourseItem) => void;
  onExit: () => void;
}) {
  // Less a card skipped on the way (withoutCard).
  const [run, setRun] = useState(opened);
  const [start] = useState(() => resume && resumeAt(run, resume));
  // Null until Start: after the story, or the checkpoint's intro, so its clock doesn't start on the course screen's tap.
  const [queue, setQueue] = useState<Step[] | null>(() =>
    start ? start.queue : run.story.length || run.kind === "checkpoint" ? null : run.steps(),
  );
  const [done, setDone] = useState(start?.done ?? 0);
  // None in a checkpoint: it runs against the clock.
  const [pace] = useState(() => (run.kind === "checkpoint" ? undefined : scenePacer()));
  const [firstTry, setFirstTry] = useState<Record<string, boolean>>(resume?.firstTry ?? {});
  // `passed` is false only for a checkpoint that missed its star now and had none before.
  const [result, setResult] = useState<({ joined: number; graded: number; passed: boolean } & Partial<CheckpointRewards>) | null>(null);
  const { cards } = run;
  const hadStar = run.kind === "checkpoint" && !!state.lessons[run.id];

  // `tries` is passed in rather than read from state: the last step's answer isn't in state yet when it finishes.
  // `skip` is the card skipped on this step: the run and the steps left go on without it.
  const advance = (tries: Record<string, boolean>, requeue?: Step, skip?: string) => {
    const current = skip ? withoutCard(run, skip) : run;
    const rest = queue!.slice(1).filter((s) => !stepCards(s).some((c) => c.id === skip));
    // A few steps later, so it isn't answered from memory of the last screen. Near the end that may put it after the
    // recap steps (the pair not to mix up, the ordering): a gap matters more than keeping them last.
    if (requeue) rest.splice(Math.min(REQUEUE_GAP, rest.length), 0, requeue);
    setRun(current);
    setDone((n) => n + 1);
    setQueue(rest);
    if (rest.length === 0) {
      const now = new Date();
      const finished = finishRun(state, current, tries, now);
      const { cards } = current;
      playSound(finishSound(cards.filter((c) => tries[c.id]).length / cards.length));
      setResult({
        joined: cards.filter((c) => !state.progress[c.id]).length,
        graded: cards.filter((c) => state.progress[c.id] && finished.progress[c.id] !== state.progress[c.id]).length,
        passed: isPassed(current, tries) || hadStar,
        ...(current.kind === "checkpoint" && isPassed(current, tries) && checkpointRewards(state, finished, now)),
      });
      update((s) => finishRun(s, current, tries, now));
    }
  };
  // Not an answer: the card's first try is dropped, so it counts neither way.
  const onSkip = (step: AskStep) => {
    const id = step.question.card.id;
    const { [id]: _dropped, ...tries } = firstTry;
    setFirstTry(tries);
    update((s) => skipCard(s, id, new Date()));
    advance(tries, undefined, id);
  };

  // A finished run has nothing to come back to: its result is in the progress already.
  useEffect(() => saveRun(result ? null : { id: run.id, cards, queue, done, firstTry }), [queue, done, firstTry, result]);

  const leave = () => {
    if (!result) update((s) => abandonCheckpoint(s, run, firstTry, new Date()));
    saveRun(null);
    onExit();
  };
  // Once a step is done, ✕ asks first: one stray tap would drop the answers, or cost a checkpoint try.
  const [confirmLeave, setConfirmLeave] = useState(false);
  const countsAsTry = abandonCheckpoint(state, run, firstTry, new Date()) !== state;

  // Every step starts at the top: the last one may have been scrolled down to its hint.
  useEffect(() => {
    if (done) scrollTo(0, 0);
  }, [done]);

  // A card picked wrong comes back as a new question, its options drawn and shuffled again: the retry tests the
  // answer, not where it sat.
  const onChosen = (step: AskStep, right: boolean) => {
    const card = step.question.card;
    const tries = card.id in firstTry ? firstTry : { ...firstTry, [card.id]: right };
    setFirstTry(tries);
    advance(tries, right ? undefined : askStep(card, deck, Math.random));
  };
  // Recorded as soon as the answer shows, not on Continue: leaving right after seeing it still counts as a try.
  const onAnswered = (step: AskStep, right: boolean) =>
    setFirstTry((t) => (step.question.card.id in t ? t : { ...t, [step.question.card.id]: right }));
  // A timed question left for another app is set aside, not graded: it comes back later as a new question.
  const onSetAside = (step: AskStep) => advance(firstTry, askStep(step.question.card, deck, Math.random));

  if (result && !result.passed) {
    return (
      <section class="done checkpoint">
        <p class="eyebrow">★ Checkpoint</p>
        <h1>Not yet: {run.title}</h1>
        <p>
          {cards.filter((c) => firstTry[c.id]).length} of {cards.length} right on the first try
        </p>
        <p class="meta">
          The star takes {checkpointNeeds(run)} of {cards.length}, the real test's pass mark. The cards you missed join Mistakes and come back in your reviews.
        </p>
        <p class="meta">
          Try again from {timeOfDay(new Date(Date.now() + CHECKPOINT_PAUSE_MS))}, with the cards you missed: a pause makes it test what
          stayed, not what you just saw.
        </p>
        <button class="primary" onClick={onExit}>
          Back to lessons
        </button>
      </section>
    );
  }

  if (result) {
    const right = cards.filter((c) => firstTry[c.id]).length;
    return (
      <section class={run.kind === "checkpoint" ? "done checkpoint" : "done"}>
        {run.kind === "checkpoint" && <p class="eyebrow">★ Checkpoint</p>}
        <h1>✓ {run.title}</h1>
        <p>
          {right} of {cards.length} right on the first try
        </p>
        {hadStar && right < checkpointNeeds(run) && <p class="meta">Below the pass mark this time; your star stays.</p>}
        {result.item && (
          <div class="promoted">
            <img class="found" src={itemImage(result.item, result.itemState!)} width={128} height={128} alt="" />
            <p class="eyebrow">New item</p>
            <h2>{result.item.title}</h2>
            {result.itemState === "worn" && <p class="meta">Worn already: polish it from its part of the course.</p>}
          </div>
        )}
        {result.stars !== undefined &&
          (result.newRank ? (
            <Promotion rank={result.newRank} />
          ) : (
            <p class="meta">
              ★ {result.stars} of {UNITS.length}
              {result.hint && ` · ${result.hint}`}
            </p>
          ))}
        {result.joined > 0 && <p class="meta">{result.joined} new cards join your reviews: they come back in a day or two.</p>}
        {result.graded > 0 && (
          <p class="meta">
            {result.graded} {result.graded === 1 ? "card" : "cards"} rescheduled: right ones later, missed ones soon.
          </p>
        )}
        {opened.cards.length > cards.length && <p class="meta">Skipped cards wait in Progress, to bring back any time.</p>}
        {run.kind === "lesson" && result.joined === 0 && result.graded === 0 && (
          <p class="meta">None of these cards was due: this was practice.</p>
        )}
        {next?.kind === "checkpoint" ? (
          // The unit's test is an event, not one more lesson: its own colour, and the unit named on a second line.
          <button class="primary checkpoint-next" onClick={() => onOpen(next)}>
            <strong>★ Checkpoint</strong>
            <small>
              {next.unit.title} · {CHECKPOINT_SIZE} questions
            </small>
          </button>
        ) : (
          <button class="primary" onClick={() => (next ? onOpen(next) : onExit())}>
            {next ? `Next: ${next.lesson.title}` : "Back to lessons"}
          </button>
        )}
        {next && (
          <button class="link" onClick={onExit}>
            Back to lessons
          </button>
        )}
      </section>
    );
  }

  const step = queue?.[0];
  // Only a checkpoint is timed: a lesson teaches, and a review reschedules on every miss.
  const limit = (s: AskStep) => (run.kind === "checkpoint" ? answerLimitMs(s) : undefined);
  const markOf = (s: AskStep) =>
    run.earlier?.includes(s.question.card.id) ? (run.kind === "checkpoint" ? "From an earlier unit" : "Review") : undefined;
  return (
    <section class={run.kind === "checkpoint" ? "lesson checkpoint" : "lesson"}>
      <div class="screen-head lesson-head">
        <button class="link close" aria-label={run.kind === "checkpoint" ? "Leave the checkpoint" : "Leave the lesson"} onClick={() => (done > 0 || Object.keys(firstTry).length > 0 ? setConfirmLeave(true) : leave())}>
          ✕
        </button>
        {/* Not over the story or a checkpoint's intro: empty there, it reads as a scroll bar. */}
        {queue && (
          <div
            class="bar"
            role="progressbar"
            aria-label="Progress"
            aria-valuemin={0}
            aria-valuemax={1}
            aria-valuenow={done / (done + queue.length)}
            aria-valuetext={`${done} of ${done + queue.length} steps`}
          >
            <div style={{ width: `${(100 * done) / (done + queue.length)}%` }} />
          </div>
        )}
      </div>
      {confirmLeave && (
        <Modal class="confirm" label="leave-title" onClose={() => setConfirmLeave(false)}>
          {(close) => (
            <>
              <h2 id="leave-title">{run.kind === "checkpoint" ? "Leave the checkpoint?" : "Leave the lesson?"}</h2>
              <p>
                {countsAsTry
                  ? `It counts as a try: the next one opens at ${timeOfDay(new Date(Date.now() + CHECKPOINT_PAUSE_MS))}.`
                  : "Your answers so far won't be kept."}
              </p>
              <button class="primary" onClick={close}>
                Keep going
              </button>
              <button class="link" onClick={leave}>
                Leave
              </button>
            </>
          )}
        </Modal>
      )}
      {!step && run.kind === "checkpoint" ? (
        <>
          <p class="eyebrow">★ Checkpoint</p>
          <h1>{run.title}</h1>
          <p>
            {cards.length} questions, each against the clock: a longer question gets more time. Out of time counts as a
            miss.
            {!!run.earlier?.length && ` ${run.earlier.length} of them come from earlier units, so they stay fresh.`}
          </p>
          <p class="meta">
            The star takes {checkpointNeeds(run)} of {cards.length} right on the first try. Leaving after an answer counts
            as a try. A question left for another app comes back later, not counted.
          </p>
          <button class="primary" onClick={() => setQueue(run.steps())}>
            Start
          </button>
        </>
      ) : !step ? (
        <Story id={run.id} title={run.title} story={run.story} onStart={() => setQueue(run.steps())} />
      ) : step.kind === "choose" ? (
        <Choose
          key={done}
          question={step.question}
          limitMs={limit(step)}
          mark={markOf(step)}
          pace={pace}
          onDone={(right) => onChosen(step, right)}
          onAnswered={(right) => onAnswered(step, right)}
          onSetAside={() => onSetAside(step)}
          onSkip={() => onSkip(step)}
        />
      ) : step.kind === "tiles" ? (
        <Tiles
          key={done}
          question={step.question}
          limitMs={limit(step)}
          mark={markOf(step)}
          pace={pace}
          onDone={(right) => onChosen(step, right)}
          onAnswered={(right) => onAnswered(step, right)}
          onSetAside={() => onSetAside(step)}
          onSkip={() => onSkip(step)}
        />
      ) : step.kind === "match" ? (
        <Match key={done} pairs={step.pairs} onDone={() => advance(firstTry)} />
      ) : step.kind === "contrast" ? (
        <Contrast key={done} cards={step.cards} onDone={() => advance(firstTry)} />
      ) : (
        <Order key={done} items={step.items} when={step.when} onDone={() => advance(firstTry)} />
      )}
    </section>
  );
}

/** "18:40", in the learner's own clock. */
export const timeOfDay = (d: Date) => d.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });

interface CheckpointRewards {
  /** Stars once this checkpoint is in: a checkpoint passed before adds none. */
  stars: number;
  /** The rank this checkpoint brought, if any; else what the next one takes. */
  newRank: RankLevel | undefined;
  hint: string | null;
  /** The item whose last missing checkpoint this was, and how it looks right away. */
  item: Item | undefined;
  itemState: ItemState | undefined;
}

/** What passing a checkpoint brought, from the state before the run and after it. */
function checkpointRewards(before: SavedState, after: SavedState, now: Date): CheckpointRewards {
  const mockPassed = after.bestMock >= PASS_MARK;
  const was = rankFor(checkpointStars(UNITS, before.lessons), mockPassed);
  const stars = checkpointStars(UNITS, after.lessons);
  const rank = rankFor(stars, mockPassed);
  const item = ITEMS.find((i) => checkpointsLeft(i, UNITS, deck, before.lessons) > 0 && checkpointsLeft(i, UNITS, deck, after.lessons) === 0);
  return {
    stars,
    newRank: rank !== was ? rank : undefined,
    hint: nextRankHint(stars, mockPassed),
    item,
    itemState: item && itemState(item, UNITS, studyDeck(deck, after.skipped), after, now),
  };
}

function Story({ id, title, story, onStart }: { id: string; title: string; story: Beat[]; onStart: () => void }) {
  // One tap target per term in the whole story, none for a term the story explains itself.
  const seen = explainedIn(id);
  return (
    <>
      <h1>{title}</h1>
      <ol class="thread">
        {story.map((b) => (
          <li>
            {b.when && <span class="when">{b.when}</span>}
            {bold(b.text, seen)}
          </li>
        ))}
      </ol>
      <button class="primary" onClick={onStart}>
        Start
      </button>
    </>
  );
}

function bold(text: string, seen: Set<Term>) {
  return text.split(/\*\*(.+?)\*\*/).map((part, i) => (i % 2 ? <strong>{withTerms(part, seen)}</strong> : withTerms(part, seen)));
}

/**
 * Counts down from `limitMs` (none: no limit) until `stopped`, and calls `onOut` once when time runs out. Time is
 * read from the clock, so a trip to another app to look the answer up still uses it. Returns the milliseconds left.
 */
function useCountdown(limitMs: number | undefined, stopped: boolean, onOut: () => void): number | undefined {
  const [deadline] = useState(() => (limitMs ? Date.now() + limitMs : undefined));
  const [left, setLeft] = useState(limitMs);
  const out = useRef(false);
  useEffect(() => {
    if (!deadline || stopped) return;
    const t = setInterval(() => {
      const ms = Math.max(0, deadline - Date.now());
      setLeft(ms);
      if (ms === 0 && !out.current) {
        out.current = true;
        onOut();
      }
    }, 250);
    return () => clearInterval(t);
  }, [deadline, stopped]);
  return left;
}

function TimeBar({ left, limitMs, out }: { left: number; limitMs: number; out: boolean }) {
  const seconds = Math.ceil(left / 1000);
  return (
    <div class="timer" role="timer" aria-label={out ? "Out of time" : `${seconds} seconds left`}>
      <div class="bar">
        <div style={{ width: `${(100 * left) / limitMs}%` }} />
      </div>
      <span>{out ? "Out of time" : `${seconds} s`}</span>
    </div>
  );
}

/**
 * True once the app went to the background while `watching`: a timed question then is set aside rather than run out
 * on a phone call.
 */
function useLeftApp(watching: boolean): boolean {
  const [left, setLeft] = useState(false);
  useEffect(() => {
    if (!watching) return;
    const onChange = () => document.hidden && setLeft(true);
    document.addEventListener("visibilitychange", onChange);
    return () => document.removeEventListener("visibilitychange", onChange);
  }, [watching]);
  return left;
}

/** Taps this soon after Continue appears are dropped: a quick double tap on an answer would skip its feedback. */
const CONTINUE_GUARD_MS = 400;

function Continue({ onClick }: { onClick: () => void }) {
  const [shownAt] = useState(Date.now);
  return (
    <button class="primary continue" onClick={() => Date.now() - shownAt >= CONTINUE_GUARD_MS && onClick()}>
      Continue
    </button>
  );
}

/**
 * An answer's scene, played once on the question card's lower corner: the eyes are on the options then, and the thumb
 * that tapped one hides the bottom of the screen, where Continue is.
 */
function SceneOnCard({ scene }: { scene: Scene }) {
  return <span class="scene" aria-hidden="true" style={{ backgroundImage: `url(${SCENE_IMAGES[scene]})` }} />;
}

/**
 * What an answer opens: the hint and the pictures. Below the options, so the right one stays in view under the
 * question however tall the pictures are. A checkpoint shows no hint: hints name neighbouring facts ("not X — that's
 * Y"), which would answer its later questions.
 */
function Opened({ card, hint }: { card: StudyCard; hint: boolean }) {
  return (
    <article class="card opened">
      {hint && <Hint card={card} />}
      <div class="media">
        <Media card={card} />
      </div>
      <AskedNote card={card} />
    </article>
  );
}

/** The verdict for screen readers: the options only change colour and become disabled, which is not announced. */
function Verdict({ text }: { text: string }) {
  return (
    <p class="visually-hidden" role="status">
      {text}
    </p>
  );
}

/** Shown in place of the options when a timed question was left for another app. */
function SetAside({ onContinue }: { onContinue: () => void }) {
  return (
    <>
      <p class="meta">You left the app, so this question is set aside: it comes back later, not counted.</p>
      <Continue onClick={onContinue} />
    </>
  );
}

/**
 * A pick from the options; then the card opens: the hint and the pictures stay until Continue. Shared with review rounds.
 * With `limitMs` (a checkpoint, where the first try is graded), a tap only selects and Check commits, so a slip of the
 * thumb can be fixed; running out of time counts as a wrong pick, the answer opens without the hint, and the flag waits for the answer so a note can't run
 * the clock out. Left for another app, the question calls `onSetAside` instead.
 */
export function Choose({
  question,
  limitMs,
  mark,
  pace,
  onDone,
  onSetAside,
  onAnswered,
  onSkip,
}: {
  question: Question;
  limitMs?: number;
  /** Above the topic: why a card from elsewhere is asked here ("Review", "From an earlier unit"). */
  mark?: string;
  /** Picks the scene the answer plays; none in review rounds. */
  pace?: ScenePacer;
  onDone: (right: boolean) => void;
  onSetAside?: () => void;
  /** Called once, as the answer or the timeout shows. */
  onAnswered?: (right: boolean) => void;
  /** Skips an `unlikely` card, before or after the answer (AskedMark). */
  onSkip?: () => void;
}) {
  const { card, correct } = question;
  const [selected, setSelected] = useState<string | null>(null);
  const [picked, setPicked] = useState<string | null>(null);
  const [out, setOut] = useState(false);
  const [scene, setScene] = useState<Scene>();
  const answered = picked !== null || out;
  const setAside = useLeftApp(!!limitMs && !answered);
  const left = useCountdown(limitMs, answered || setAside, () => {
    setOut(true);
    onAnswered?.(false);
    playSound("wrong");
  });
  const commit = (o: string) => {
    const s = pace?.(card, o === correct);
    setPicked(o);
    onAnswered?.(o === correct);
    setScene(s);
    playSound(answerSound(s, o === correct));
  };

  return (
    <>
      <article class="card">
        <p class="topic">
          {mark ? `${mark} · ${card.topic}` : card.topic}
          <AskedMark card={card} onSkip={onSkip} />
        </p>
        <h2>{card.front}</h2>
        {(!limitMs || answered) && <FlagCard card={card} />}
        <ReadAloud text={spokenQuestion(card.front, question.options)} />
        {scene && <SceneOnCard scene={scene} />}
      </article>
      {setAside ? (
        <SetAside onContinue={onSetAside!} />
      ) : (
        <>
          {limitMs && left !== undefined && <TimeBar left={left} limitMs={limitMs} out={out} />}
          <div class="options">
            {question.options.map((o) => (
              <button
                class={answered ? (o === correct ? "right" : o === picked ? "wrong" : "") : o === selected ? "selected" : ""}
                aria-pressed={limitMs && !answered ? o === selected : undefined}
                disabled={answered}
                onClick={() => (limitMs ? setSelected(o) : commit(o))}
              >
                {o}
              </button>
            ))}
          </div>
          <Verdict text={!answered ? "" : picked === correct ? "Right" : `${out ? "Out of time" : "Wrong"}. The answer is ${correct}`} />
          {answered && <Opened card={card} hint={!limitMs} />}
          {answered ? (
            <Continue onClick={() => onDone(picked === correct)} />
          ) : (
            limitMs && (
              <button class="primary" disabled={selected === null} onClick={() => commit(selected!)}>
                Check
              </button>
            )
          )}
        </>
      )}
    </>
  );
}

/**
 * A list answer as tiles: pick as many as the answer has items, then Check. Right only when the picked set is
 * exactly the answer; after Check the missed items show too, so the whole list is seen once more. With `limitMs`, running
 * out of time checks the tiles as they are and counts as wrong; the flag and leaving the app work as in Choose.
 */
export function Tiles({
  question,
  limitMs,
  mark,
  pace,
  onDone,
  onSetAside,
  onAnswered,
  onSkip,
}: {
  question: ListQuestion;
  limitMs?: number;
  mark?: string;
  pace?: ScenePacer;
  onDone: (right: boolean) => void;
  onSetAside?: () => void;
  onAnswered?: (right: boolean) => void;
  onSkip?: () => void;
}) {
  const { card, items, pool } = question;
  const [picked, setPicked] = useState<string[]>([]);
  const [checkedByTap, setChecked] = useState(false);
  const [out, setOut] = useState(false);
  const [scene, setScene] = useState<Scene>();
  const checked = checkedByTap || out;
  const setAside = useLeftApp(!!limitMs && !checked);
  const left = useCountdown(limitMs, checked || setAside, () => {
    setOut(true);
    onAnswered?.(false);
    playSound("wrong");
  });
  const right = !out && picked.length === items.length && picked.every((p) => items.includes(p));
  const toggle = (t: string) => setPicked((p) => (p.includes(t) ? p.filter((x) => x !== t) : [...p, t]));
  const tileClass = (t: string) =>
    !checked ? (picked.includes(t) ? "selected" : "") : items.includes(t) ? (picked.includes(t) ? "right" : "missed") : picked.includes(t) ? "wrong" : "";

  return (
    <>
      <article class="card">
        <p class="topic">
          {mark ? `${mark} · ${card.topic}` : card.topic}
          <AskedMark card={card} onSkip={onSkip} />
        </p>
        <h2>{card.front}</h2>
        {(!limitMs || checked) && <FlagCard card={card} />}
        <ReadAloud text={spokenQuestion(card.front)} />
        {scene && <SceneOnCard scene={scene} />}
      </article>
      {setAside ? (
        <SetAside onContinue={onSetAside!} />
      ) : (
        <>
          {limitMs && left !== undefined && <TimeBar left={left} limitMs={limitMs} out={out} />}
          <p class="meta tiles-count">
            Pick {items.length} · {picked.length} picked
          </p>
          <div class="tiles">
            {pool.map((t) => (
              <button class={tileClass(t)} aria-pressed={picked.includes(t)} disabled={checked} onClick={() => toggle(t)}>
                {t}
              </button>
            ))}
          </div>
          <Verdict text={!checked ? "" : right ? "Right" : `${out ? "Out of time" : "Wrong"}. The answer is ${items.join(", ")}`} />
          {checked && <Opened card={card} hint={!limitMs} />}
          {checked ? (
            <Continue onClick={() => onDone(right)} />
          ) : (
            <button
              class="primary"
              disabled={picked.length !== items.length}
              onClick={() => {
                const s = pace?.(card, right);
                setChecked(true);
                onAnswered?.(right);
                setScene(s);
                playSound(answerSound(s, right));
              }}
            >
              Check
            </button>
          )}
        </>
      )}
    </>
  );
}

/** A finger travelling this far turns a tap on an answer into a drag. */
const DRAG_START_PX = 6;

interface Drag {
  answer: string;
  x0: number;
  y0: number;
  dx: number;
  dy: number;
  moved: boolean;
}

/**
 * Two cards easily mixed up and their two answers, so the difference itself is what's tested. Each answer goes with one
 * question, which keeps a pair right even when one question alone would also accept the other answer ("Which line is
 * part of the pledge?" next to "How does it end?"). The learner places both: drag an answer onto its question, or tap
 * it and then the question (a drag needs a tap alternative); a placed answer moves again or goes back with a tap.
 * Check grades both. Practice only: it doesn't count towards the first try.
 */
export function Contrast({ cards, onDone }: { cards: [StudyCard, StudyCard]; onDone: () => void }) {
  const [answers] = useState(() => shuffle(cards.map((c) => c.back), Math.random));
  const [placed, setPlaced] = useState<(string | null)[]>([null, null]);
  const [selected, setSelected] = useState<string | null>(null);
  const [drag, setDrag] = useState<Drag | null>(null);
  const [checked, setChecked] = useState(false);
  const slots = useRef<(HTMLElement | null)[]>([]);
  const bank = answers.filter((a) => !placed.includes(a));

  // Into slot `i`. From the other slot it swaps with what was there; from the bank it sends that back.
  const put = (answer: string, i: number) => {
    setPlaced((p) => {
      const from = p.indexOf(answer);
      const next = p.map((x) => (x === answer ? null : x));
      if (from !== -1 && from !== i) next[from] = p[i];
      next[i] = answer;
      return next;
    });
    setSelected(null);
  };
  const tapSlot = (i: number) => {
    if (selected) put(selected, i);
    else if (placed[i]) setPlaced((p) => p.map((x, j) => (j === i ? null : x)));
  };
  const tapAnswer = (answer: string) => {
    const slot = placed.indexOf(answer);
    if (slot !== -1) return tapSlot(slot);
    setSelected((s) => (s === answer ? null : answer));
  };

  const grab = (answer: string) => ({
    onPointerDown: (e: PointerEvent) => {
      // Touch is captured to the answer already; a mouse needs it to keep the moves once off the chip.
      try {
        (e.currentTarget as Element).setPointerCapture(e.pointerId);
      } catch {}
      setDrag({ answer, x0: e.clientX, y0: e.clientY, dx: 0, dy: 0, moved: false });
    },
    onPointerMove: (e: PointerEvent) =>
      setDrag((d) => {
        if (!d) return d;
        const dx = e.clientX - d.x0;
        const dy = e.clientY - d.y0;
        return { ...d, dx, dy, moved: d.moved || Math.hypot(dx, dy) > DRAG_START_PX };
      }),
    onPointerUp: (e: PointerEvent) => {
      const d = drag;
      setDrag(null);
      if (!d) return;
      if (!d.moved) return tapAnswer(answer);
      const target = slots.current.findIndex((s) => {
        const r = s?.getBoundingClientRect();
        return r && e.clientX >= r.left && e.clientX <= r.right && e.clientY >= r.top && e.clientY <= r.bottom;
      });
      if (target !== -1) put(answer, target);
      else setPlaced((p) => p.map((x) => (x === answer ? null : x)));
    },
    onPointerCancel: () => setDrag(null),
    // The pointer handlers already handled the tap; a click from the keyboard has no pointer behind it.
    onClick: (e: MouseEvent) => e.detail === 0 && tapAnswer(answer),
  });
  const chip = (answer: string) => (
    <button
      class={`chip${answer === selected ? " selected" : ""}${drag?.answer === answer && drag.moved ? " dragging" : ""}`}
      aria-pressed={answer === selected}
      style={drag?.answer === answer && drag.moved ? { transform: `translate(${drag.dx}px, ${drag.dy}px)` } : undefined}
      {...grab(answer)}
    >
      {answer}
    </button>
  );

  if (checked) {
    return (
      <>
        <h2 class="task">Don't mix them up</h2>
        {cards.map((card, i) => (
          <article class="card contrast">
            <p class="topic">{card.topic}</p>
            <h2>{card.front}</h2>
            {placed[i] === card.back ? (
              <p class="slot right">{card.back}</p>
            ) : (
              <p class="slot wrong">
                <s>{placed[i]}</s>
                {card.back}
              </p>
            )}
            <Hint card={card} />
            <FlagCard card={card} />
          </article>
        ))}
        <Continue onClick={onDone} />
      </>
    );
  }

  return (
    <>
      <h2 class="task">Don't mix them up</h2>
      <p class="meta">Drag each answer to its question, or tap the answer, then the question.</p>
      {cards.map((card, i) => (
        <article class="card contrast">
          <p class="topic">{card.topic}</p>
          <h2>{card.front}</h2>
          <div
            ref={(el) => {
              slots.current[i] = el;
            }}
            class={`slot drop${placed[i] ? " filled" : ""}${selected && !placed[i] ? " ready" : ""}`}
            role="button"
            tabIndex={0}
            aria-label={placed[i] ? `Answer: ${placed[i]}. Tap to take it back` : `Put the answer here: ${card.front}`}
            onClick={() => !placed[i] && tapSlot(i)}
            onKeyDown={(e) => (e.key === "Enter" || e.key === " ") && (e.preventDefault(), tapSlot(i))}
          >
            {placed[i] ? chip(placed[i]!) : "Drop the answer here"}
          </div>
          <FlagCard card={card} />
        </article>
      ))}
      <div class="bank" aria-label="Answers">
        {bank.map(chip)}
      </div>
      {placed.every((p) => p !== null) && (
        <button
          class="primary"
          onClick={() => {
            setChecked(true);
            playSound(placed.every((p, i) => p === cards[i].back) ? "right" : "wrong");
          }}
        >
          Check
        </button>
      )}
    </>
  );
}

type Side = 0 | 1;

/** Tap one side, then its partner; a wrong partner flashes and the pick is dropped. */
function Match({ pairs, onDone }: { pairs: [string, string][]; onDone: () => void }) {
  const [columns] = useState(() => [0, 1].map(() => shuffle(pairs.map((_, i) => i), Math.random)));
  const [selected, setSelected] = useState<{ side: Side; pair: number } | null>(null);
  const [matched, setMatched] = useState<number[]>([]);
  const [wrong, setWrong] = useState<{ side: Side; pair: number }[]>([]);
  const finished = matched.length === pairs.length;
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(onDone, MATCHED_PAUSE_MS);
    return () => clearTimeout(t);
  }, [finished]);
  useEffect(() => {
    if (wrong.length === 0) return;
    const t = setTimeout(() => setWrong([]), 400);
    return () => clearTimeout(t);
  }, [wrong]);

  const tap = (side: Side, pair: number) => {
    // Tapping the selected item again lets it go.
    if (selected?.side === side && selected.pair === pair) return setSelected(null);
    if (!selected || selected.side === side) return setSelected({ side, pair });
    if (selected.pair === pair) {
      setMatched((m) => [...m, pair]);
      playSound("right");
    } else {
      setWrong([selected, { side, pair }]);
      playSound("wrong");
    }
    setSelected(null);
  };

  return (
    <>
      <h2 class="task">Match the pairs</h2>
      <div class="match">
        {columns.map((order, side) => (
          <div>
            {order.map((pair) => {
              const isWrong = wrong.some((w) => w.side === side && w.pair === pair);
              const isSelected = selected?.side === side && selected.pair === pair;
              return (
                <button
                  class={matched.includes(pair) ? "matched" : isWrong ? "wrong" : isSelected ? "selected" : ""}
                  aria-pressed={isSelected}
                  disabled={matched.includes(pair)}
                  onClick={() => tap(side as Side, pair)}
                >
                  {pairs[pair][side]}
                </button>
              );
            })}
          </div>
        ))}
      </div>
    </>
  );
}

/** How long the learner's own order stays on screen before the rows move to their right places. */
const ORDER_HOLD_MS = 500;

/**
 * An order's result, in the right order. Each row is first drawn where the learner put it, then moves to its place, so
 * a swap shows as two rows trading places; a misplaced row also says where it was put. Without motion
 * (prefers-reduced-motion) the rows stand in the right order from the start. `rows[i].place` is where the learner put
 * the i-th item. A `hint` goes last, under the place.
 */
export function OrderResult({ rows }: { rows: { content: ComponentChildren; place: number; hint?: ComponentChildren }[] }) {
  const list = useRef<HTMLOListElement>(null);
  useLayoutEffect(() => {
    const ol = list.current!;
    if (rows.every((r, i) => r.place === i) || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    // Rows differ in height (a hint wraps), so a row's top in each order is the sum of the rows above it there.
    const items = [...ol.children] as HTMLElement[];
    const gap = parseFloat(getComputedStyle(ol).rowGap) || 0;
    const tops = (order: number[]) => {
      const top: number[] = [];
      let y = 0;
      for (const i of order) (top[i] = y), (y += items[i].offsetHeight + gap);
      return top;
    };
    const right = tops(rows.map((_, i) => i));
    const theirs = tops(rows.map((_, i) => i).sort((a, b) => rows[a].place - rows[b].place));
    items.forEach((el, i) => (el.style.transform = `translateY(${theirs[i] - right[i]}px)`));
    const t = setTimeout(() => {
      for (const el of items) {
        el.style.transition = "transform 0.6s ease-in-out";
        el.style.transform = "";
      }
    }, ORDER_HOLD_MS);
    return () => clearTimeout(t);
  }, []);

  return (
    <ol class="events result" ref={list}>
      {rows.map(({ content, place, hint }, i) => (
        <li class={place === i ? "ok" : "bad"}>
          {content}
          {place !== i && <small class="your-place">You put it {ordinal(place + 1)}</small>}
          {hint}
        </li>
      ))}
    </ol>
  );
}

const ordinal = (n: number) => n + (n % 100 >= 11 && n % 100 <= 13 ? "th" : (["th", "st", "nd", "rd"][n % 10] ?? "th"));

/**
 * Tap oldest first; a tap on a picked item puts it back. Checked only on Check, like the Timeline rounds. The dates
 * show only in the result: before, they would give the order away.
 */
export function Order({ items, when = {}, onDone }: { items: string[]; when?: Record<string, string>; onDone: () => void }) {
  const [shown] = useState(() => {
    const s = shuffle(items, Math.random);
    return s.every((x, i) => x === items[i]) ? [...s.slice(1), s[0]] : s;
  });
  const [picked, setPicked] = useState<string[]>([]);
  const [checked, setChecked] = useState(false);
  const toggle = (x: string) => setPicked((p) => (p.includes(x) ? p.filter((y) => y !== x) : [...p, x]));

  if (checked) {
    const allRight = picked.every((x, i) => x === items[i]);
    return (
      <>
        <h2 class="task">{allRight ? "✓ Right order" : "✗ The order is:"}</h2>
        <OrderResult
          rows={items.map((x) => ({
            content: when[x] ? (
              <>
                <strong>{when[x]}</strong> {x}
              </>
            ) : (
              x
            ),
            place: picked.indexOf(x),
          }))}
        />
        <Continue onClick={onDone} />
      </>
    );
  }

  return (
    <>
      <h2 class="task">Put in order, oldest first</h2>
      <div class="events">
        {[...picked, ...shown.filter((x) => !picked.includes(x))].map((x) => {
          const pos = picked.indexOf(x);
          return (
            <button key={x} class={pos >= 0 ? "event chosen" : "event"} onClick={() => toggle(x)}>
              {pos >= 0 && <span class="pos">{pos + 1}</span>}
              {x}
            </button>
          );
        })}
      </div>
      <button
        class="primary"
        disabled={picked.length < items.length}
        onClick={() => {
          setChecked(true);
          playSound(picked.every((x, i) => x === items[i]) ? "right" : "wrong");
        }}
      >
        Check
      </button>
    </>
  );
}
