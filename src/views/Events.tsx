import { useLayoutEffect, useRef, useState } from "preact/hooks";
import { formatYear, timelineEvents } from "../lib/events";
import { focusOf } from "../lib/pictureFocus";
import type { Progress } from "../lib/scheduler";
import type { StudyCard } from "../types";
import { CardFace } from "./CardFace";
import { Icon } from "./Icon";
import { ScreenHead } from "./ScreenHead";

/**
 * The course's timeline in brief, for the course screen: a tick per event, lit once a card on it is met. Opens Events.
 */
export function EventStrip({ deck, progress, onOpen }: { deck: StudyCard[]; progress: Progress; onOpen: () => void }) {
  const events = timelineEvents(deck);
  const isMet = (cards: StudyCard[]) => cards.some((c) => progress[c.id]);
  return (
    <button class="event-strip" onClick={onOpen}>
      <span class="event-strip-head">
        <Icon name="events" />
        <strong>Timeline</strong>
        <small>
          {events.filter((e) => isMet(e.cards)).length} of {events.length} events opened
        </small>
      </span>
      <span class="ticks" aria-hidden="true">
        {events.map((e) => (
          <span class={isMet(e.cards) ? "met" : ""} />
        ))}
      </span>
      <span class="event-strip-ends" aria-hidden="true">
        <small>{formatYear(events[0].year)}</small>
        <small>{formatYear(events[events.length - 1].year)}</small>
      </span>
    </button>
  );
}

/**
 * Every dated event of the course on one line. An event with a card met shows its label and picture and opens that
 * card on a tap; one still ahead shows only its year and "?", so the line fills in as the lessons go. The timeline
 * round starts from here.
 */
export function Events({ deck, progress, onBack, onRound }: { deck: StudyCard[]; progress: Progress; onBack: () => void; onRound: () => void }) {
  const events = timelineEvents(deck).map((e) => ({ ...e, met: e.cards.find((c) => progress[c.id]) }));
  const met = events.filter((e) => e.met).length;
  const [opened, setOpened] = useState<StudyCard | null>(null);
  // Where the line was scrolled when a card covered it, so closing the card comes back to the same event.
  const listScroll = useRef<number | null>(null);
  useLayoutEffect(() => {
    if (opened || listScroll.current === null) return;
    scrollTo(0, listScroll.current);
    listScroll.current = null;
  }, [opened]);
  const open = (card: StudyCard) => ((listScroll.current = scrollY), setOpened(card), scrollTo(0, 0));

  if (opened) {
    return (
      <section class="stats">
        <ScreenHead back="Timeline" onBack={() => setOpened(null)} />
        <CardFace key={opened.id} card={opened} deck={deck} revealed />
      </section>
    );
  }

  return (
    <section class="stats">
      <ScreenHead back="Lessons" onBack={onBack} />
      <h1>Timeline</h1>
      <p class="meta">
        {met} of {events.length} events opened{met < events.length && ": lessons open the rest"}
      </p>
      <button class="secondary" onClick={onRound}>
        Timeline round: put events in order
      </button>
      <ol class="thread event-line">
        {events.map((e) => {
          const picture = e.cards.find((c) => c.look?.length)?.look?.[0];
          const card = e.met;
          return card ? (
            <li>
              <button onClick={() => open(card)}>
                <span>
                  <span class="when">{formatYear(e.year)}</span>
                  {e.event}
                </span>
                {picture && <img src={picture.src} alt="" loading="lazy" style={{ objectPosition: focusOf(picture.src) }} />}
              </button>
            </li>
          ) : (
            <li class="ahead">
              <span class="when">{formatYear(e.year)}</span>
              <span aria-label="Not opened yet">?</span>
            </li>
          );
        })}
      </ol>
    </section>
  );
}
