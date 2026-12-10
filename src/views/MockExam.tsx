import type { JSX } from "preact";
import { useEffect, useState } from "preact/hooks";
import type { Update } from "../App";
import { cardsById } from "../lib/cardIndex";
import { EXAM_MINUTES, EXAM_SIZE, joinPicks, listItems, makeExam, PASS_MARK, PICKS_JOIN, type ExamQuestion } from "../lib/quiz";
import { deckRecall, gradeAnswer } from "../lib/scheduler";
import { noteMistakes } from "../lib/mistakes";
import { markStudied, recordMockScore, type SavedState } from "../lib/storage";
import { deck as allCards } from "../data/deck";
import { UNITS } from "../data/lessons";
import { checkpointStars } from "../lib/lessons";
import type { StudyCard } from "../types";
import { FlagCard } from "./FlagCard";
import { ReadAloud } from "./ReadAloud";
import { spokenQuestion } from "../lib/speech";
import { ItemChanges, itemSnapshot, type ItemSnapshot } from "./Items";
import { Modal } from "./Modal";
import { Promotion, rankFor, type RankLevel } from "./Rank";

/** Under this much time left, the clock turns to a warning. */
const WARN_MS = 5 * 60_000;
/** A paper in progress, kept apart from the saved progress: it only lives until it is finished. */
const PAPER_KEY = "lifeuk:mock";

/** What a paper needs to come back after the app is reloaded or evicted in the background. */
interface Paper {
  exam: ExamQuestion[];
  answers: (string | undefined)[];
  deadline: number;
  /** How the paper ended: Finish, or the clock. Unset while it runs. */
  ended?: "finish" | "time";
  graded?: boolean;
}

function savePaper(paper: Paper | null) {
  try {
    if (!paper) return localStorage.removeItem(PAPER_KEY);
    const { exam, ...rest } = paper;
    localStorage.setItem(PAPER_KEY, JSON.stringify({ ...rest, exam: exam.map((q) => ({ id: q.card.id, options: q.options, picks: q.picks, claim: q.claim })) }));
  } catch {
    // Storage full or blocked: the paper still runs, it just won't survive a reload.
  }
}

/** The saved paper, if its cards are all still in the deck. A paper saved before select-two asks one pick each. */
function loadPaper(deck: StudyCard[]): Paper | null {
  try {
    const raw = localStorage.getItem(PAPER_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as Omit<Paper, "exam"> & { exam: { id: string; options: string[]; picks?: 1 | 2; claim?: string }[] };
    const byId = cardsById(deck);
    const exam = saved.exam.map((q) => {
      const card = byId.get(q.id);
      const picks = q.picks ?? 1;
      if (!card) return undefined;
      const correct = q.claim !== undefined ? (q.claim === card.back ? "True" : "False") : picks === 2 ? joinPicks(q.options, listItems(card.back)) : card.back;
      return { card, options: q.options, picks, claim: q.claim, correct };
    });
    // JSON keeps a skipped question as null: back to undefined, "no answer".
    const answers = saved.answers.map((a) => a ?? undefined);
    return exam.every(Boolean) ? { ...saved, exam: exam as ExamQuestion[], answers } : null;
  } catch {
    return null;
  }
}

/**
 * Real-test conditions: no feedback until the end, one timer for the whole paper. Answers can be changed and the
 * paper reviewed until Finish; the clock runs on in another tab or app, as in a test centre.
 */
interface Props {
  deck: StudyCard[];
  state: SavedState;
  update: Update;
  visible: boolean;
  /** True while the paper is in progress or its results haven't been looked at — the app keeps it mounted then. */
  onActiveChange: (active: boolean) => void;
  /** What shows with no paper: Practice's own screen, given the paper's start. */
  idle: (start: () => void) => JSX.Element;
}

export function MockExam({ deck, state, update, visible, onActiveChange, idle }: Props) {
  // Read against every card: a paper drawn before one of its cards was skipped keeps it, its questions fixed once drawn.
  const [paper, setPaperState] = useState<Paper | null>(() => loadPaper(allCards));
  const setPaper = (p: Paper | null) => {
    setPaperState(p);
    savePaper(p);
  };
  // Items and rank as the paper started, so the results can show what passing it changed. Not kept over a reload.
  const [itemsBefore, setItemsBefore] = useState<ItemSnapshot | null>(null);
  const [rankBefore, setRankBefore] = useState<RankLevel | null>(null);
  // A paper brought back after a reload opens on its first question without an answer.
  const [at, setAt] = useState(() => Math.max(0, paper ? paper.exam.findIndex((_, i) => paper.answers[i] === undefined) : 0));
  const [reviewing, setReviewing] = useState(false);
  const [confirmFinish, setConfirmFinish] = useState(false);
  const [now, setNow] = useState(Date.now());

  const running = paper !== null && !paper.ended && now < paper.deadline;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(t);
  }, [running]);

  const finished = paper !== null && !running;
  const [resultsSeen, setResultsSeen] = useState(false);
  useEffect(() => {
    if (finished && visible) setResultsSeen(true);
  }, [finished, visible]);
  const active = paper !== null && !(finished && resultsSeen);
  useEffect(() => onActiveChange(active), [active]);

  // Answers on cards already met are graded as in every mode (gradeAnswer). A card never met stays out: lessons bring
  // new cards, and a miss on one says only that its lesson is still ahead. Questions left unanswered say nothing about
  // recall, but they do count against the score kept for Progress. `graded` makes this run once per paper, a reload
  // after time ran out included.
  useEffect(() => {
    if (!paper || running || paper.graded) return;
    const { exam, answers } = paper;
    const score = exam.filter((q, i) => answers[i] === q.correct).length;
    const time = new Date();
    update((s) => {
      const progress = { ...s.progress };
      exam.forEach((q, i) => {
        const card = progress[q.card.id];
        if (card && answers[i] !== undefined) progress[q.card.id] = gradeAnswer(card, answers[i] === q.correct, time);
      });
      // Every answered miss is a mistake, on a card not met yet too: the Mistakes round asks it a day later.
      const missed = exam.filter((q, i) => answers[i] !== undefined && answers[i] !== q.correct).map((q) => q.card.id);
      // The recall the test was taken with, before its own answers move it: the forecast's guess rate is read against it.
      return markStudied(noteMistakes(recordMockScore({ ...s, progress }, { right: score, answered: answers.filter((a) => a !== undefined).length, recall: deckRecall(deck, s.progress, time) }), missed, time), time);
    });
    setPaper({ ...paper, ended: paper.ended ?? "time", graded: true });
  }, [paper, running]);

  const stars = checkpointStars(UNITS, state.lessons);
  const rank = rankFor(stars, state.bestMock >= PASS_MARK);
  const start = () => {
    setItemsBefore(itemSnapshot(UNITS, deck, state));
    setRankBefore(rank);
    setPaper({ exam: makeExam(deck), answers: [], deadline: Date.now() + EXAM_MINUTES * 60_000 });
    setAt(0);
    setReviewing(false);
    setConfirmFinish(false);
    setResultsSeen(false);
    setNow(Date.now());
  };

  if (!paper) return idle(start);

  const { exam, answers } = paper;

  if (running) {
    const left = Math.max(0, paper.deadline - now);
    const mm = Math.floor(left / 60_000);
    const ss = String(Math.floor((left % 60_000) / 1000)).padStart(2, "0");
    const unanswered = exam.length - answers.filter((a) => a !== undefined).length;
    const clock = (
      <div class={left < WARN_MS ? "timer warn" : "timer"} role="timer" aria-label={`${mm} minutes ${ss} seconds left`}>
        <div class="bar">
          <div style={{ width: `${(100 * left) / (EXAM_MINUTES * 60_000)}%` }} />
        </div>
        <span>
          {mm}:{ss}
        </span>
      </div>
    );
    const picked = (i: number) => answers[i]?.split(PICKS_JOIN) ?? [];
    // A select-two question toggles a pick; with two picked, a third waits until one is taken back.
    const choose = (o: string) => {
      const q = exam[at];
      const was = picked(at);
      if (q.picks === 2 && was.length === 2 && !was.includes(o)) return;
      const now = q.picks === 1 ? [o] : was.includes(o) ? was.filter((x) => x !== o) : [...was, o];
      const answer = now.length ? joinPicks(q.options, now) : undefined;
      setPaper({ ...paper, answers: exam.map((_, i) => (i === at ? answer : answers[i])) });
    };

    return (
      <section class="review exam-run">
        {confirmFinish && (
          <Modal class="confirm" label="finish-title" onClose={() => setConfirmFinish(false)}>
            {(close) => (
              <>
                <h2 id="finish-title">Finish the test?</h2>
                <p>{unanswered > 0 ? `${unanswered} ${unanswered === 1 ? "question has" : "questions have"} no answer and will count as wrong.` : "Your answers can't be changed after this."}</p>
                <button class="primary" onClick={() => (close(), setPaper({ ...paper, ended: "finish" }))}>
                  Finish
                </button>
                <button class="link" onClick={close}>
                  Keep going
                </button>
              </>
            )}
          </Modal>
        )}
        {reviewing ? (
          <>
            {clock}
            <h2 class="task">Your answers</h2>
            <ol class="paper">
              {exam.map((q, i) => (
                <li>
                  <button class={answers[i] === undefined ? "blank" : ""} onClick={() => (setAt(i), setReviewing(false))}>
                    <span>
                      {q.card.front}
                      {q.claim !== undefined && <em> {q.claim}</em>}
                    </span>
                    <small>{answers[i] ?? "No answer"}</small>
                  </button>
                </li>
              ))}
            </ol>
            <button class="primary continue" onClick={() => setConfirmFinish(true)}>
              Finish test
            </button>
          </>
        ) : (
          <>
            <p class="meta">
              Question {at + 1} of {exam.length}
            </p>
            {clock}
            <article class="card">
              <h2>{exam[at].card.front}</h2>
              {exam[at].picks === 2 && <p class="meta">Choose TWO answers</p>}
              {exam[at].claim !== undefined && (
                <p class="claim">
                  <span class="meta">True or false?</span> {exam[at].claim}
                </p>
              )}
              <FlagCard key={at} card={exam[at].card} />
              <ReadAloud text={spokenQuestion(exam[at].card.front, exam[at].claim === undefined ? exam[at].options : [], exam[at].claim)} />
            </article>
            <div class="options">
              {exam[at].options.map((o) => (
                <button class={picked(at).includes(o) ? "selected" : ""} aria-pressed={picked(at).includes(o)} onClick={() => choose(o)}>
                  {o}
                </button>
              ))}
            </div>
            <div class="choices exam-nav">
              <button disabled={at === 0} onClick={() => setAt(at - 1)}>
                Back
              </button>
              {at < exam.length - 1 ? (
                <button class="primary" onClick={() => setAt(at + 1)}>
                  Next
                </button>
              ) : (
                <button class="primary" onClick={() => setReviewing(true)}>
                  Review answers
                </button>
              )}
            </div>
            <button class="link" onClick={() => setReviewing(true)}>
              Review and finish · {unanswered} without an answer
            </button>
          </>
        )}
      </section>
    );
  }

  const score = exam.filter((q, i) => answers[i] === q.correct).length;
  const mistakes = exam.filter((q, i) => answers[i] !== q.correct);
  return (
    <section class="results">
      <h1 class={score >= PASS_MARK ? "pass" : "fail"}>
        {score}/{exam.length} — {score >= PASS_MARK ? "Pass" : "Fail"}
      </h1>
      {paper.ended === "time" && <p class="meta">Time ran out.</p>}
      {rankBefore && rank !== rankBefore && <Promotion rank={rank} />}
      {itemsBefore && <ItemChanges before={itemsBefore} units={UNITS} deck={deck} state={state} />}
      {mistakes.some((q) => answers[exam.indexOf(q)] !== undefined) && <p class="meta">Wrong answers join Mistakes, best tried again from tomorrow.</p>}
      <ul class="mistakes">
        {mistakes.map((q) => (
          <li key={q.card.id}>
            <strong>
              {q.card.front}
              {q.claim !== undefined && <em> {q.claim}</em>}
            </strong>
            <span class="bad">
              <span class="visually-hidden">Your answer: </span>
              {answers[exam.indexOf(q)] ?? "no answer"}
            </span>
            <span class="ok">
              <span class="visually-hidden">Correct answer: </span>
              {q.claim !== undefined && q.correct === "False" ? `False: ${q.card.back}` : q.correct}
            </span>
            <small>{q.card.hook}</small>
            <FlagCard card={q.card} />
          </li>
        ))}
      </ul>
      <button class="primary" onClick={() => setPaper(null)}>
        New mock test
      </button>
    </section>
  );
}
