import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { explainedIn } from "../lib/glossary";
import { englishName, useHintPack } from "../lib/hintPacks";
import { creditOf } from "../lib/pictureCredits";
import { focusOf } from "../lib/pictureFocus";
import { asksToChoose, makeQuestion } from "../lib/quiz";
import { CHAPTERS, type Picture, type StudyCard } from "../types";
import { FlagCard } from "./FlagCard";
import { Icon } from "./Icon";
import { Modal } from "./Modal";
import { withTerms } from "./Term";

/** A whole card to look at, question first and the answer on reveal; nothing is graded. Progress opens hard cards in it. */
export function CardFace({ card, deck, revealed }: { card: StudyCard; deck: StudyCard[]; revealed: boolean }) {
  // "Which of these…" can't be answered without the options, so those cards list them as part of the question.
  const options = useMemo(() => (asksToChoose(card) ? makeQuestion(card, deck).options : null), [card, deck]);

  return (
    <article class={revealed ? "card revealed" : "card"}>
      <p class="topic">
        {CHAPTERS[card.chapter]} · {card.topic}
        <AskedMark card={card} />
      </p>
      <h2>{card.front}</h2>
      {options && (
        <ul class="choices-list">
          {options.map((o) => (
            <li class={revealed ? (o === card.back ? "correct" : "wrong") : ""}>{o}</li>
          ))}
        </ul>
      )}
      {revealed && (
        <>
          {!options && <p class="answer">{keepRanges(card.back)}</p>}
          <Hint card={card} />
        </>
      )}
      {/* Mounted with the question, laid out but invisible, so the media has loaded by the time the answer is
          shown; the same element stays in place on reveal, so nothing reloads. */}
      <div class={revealed ? "media" : "media preload"}>
        <Media card={card} />
      </div>
      {revealed ? (
        <>
          <AskedNote card={card} />
          <p class="ref" title="Section of the official handbook">
            <Icon name="guide" />
            <span class="visually-hidden">Official handbook, section </span>
            {card.ref}
          </p>
          {card.status === "draft" && <p class="draft">Not checked against the handbook text</p>}
        </>
      ) : (
        <p class="prompt">{options ? "Choose one in your head, then check." : "Recall the answer, then check."}</p>
      )}
      <FlagCard card={card} />
    </article>
  );
}

/**
 * How practice tests ask the card (StudyCard.asked), worded no stronger than two practice banks can show: a sample of
 * questions, not the test. None on a card asked directly.
 */
const ASKED: Record<NonNullable<StudyCard["asked"]>, string> = {
  nearby: "Not asked directly in practice tests",
  unseen: "Not seen in practice tests",
  unlikely: "Unlikely on the test",
};

/**
 * The card's `asked` mark in its header: a ribbon in the corner, yellow `nearby`, red `unseen` and `unlikely`. The
 * words wait for the answer (AskedNote), so the header stays one short line. With `onSkip`, an `unlikely` card offers
 * Skip here, before an answer: out of every round from then on, until restored from Progress.
 */
export function AskedMark({ card, onSkip }: { card: StudyCard; onSkip?: () => void }) {
  if (!card.asked) return null;
  return (
    <>
      <span class={`ribbon ${card.asked}`} aria-hidden="true" />
      <span class="visually-hidden">. {ASKED[card.asked]}</span>
      {onSkip && card.asked === "unlikely" && (
        <>
          {" · "}
          <button class="skip" title="Not asked again. Progress lists skipped cards to bring back." onClick={onSkip}>
            Skip
          </button>
        </>
      )}
    </>
  );
}

/** What the ribbon means, in words, once the card is answered or revealed. */
export function AskedNote({ card }: { card: StudyCard }) {
  if (!card.asked) return null;
  return (
    <p class={`asked-note ${card.asked}`} aria-hidden="true">
      {ASKED[card.asked]}
    </p>
  );
}

/**
 * The card's hint. With a hint language on (Progress → Settings), the 文A button switches this card's hint to it and
 * back; the next card starts in English again, like the test.
 */
export function Hint({ card }: { card: StudyCard }) {
  const pack = useHintPack();
  // Kept by card id, so a view that reuses this component for the next card shows that one in English.
  const [translatedId, setTranslatedId] = useState<string | null>(null);
  const ready = pack.status === "ready" ? pack : null;
  const translation = ready?.hints[card.id];
  const translated = translation !== undefined && translatedId === card.id;
  return (
    <p class="hook">
      {ready && translation !== undefined && (
        <button
          class={translated ? "translate on" : "translate"}
          aria-pressed={translated}
          aria-label={`Hint in ${englishName(ready.language)}`}
          onClick={() => setTranslatedId(translated ? null : card.id)}
        >
          <Icon name="translate" />
        </button>
      )}
      {ready && translated ? (
        <span lang={ready.language}>{keepRanges(translation)}</span>
      ) : (
        // Terms only in the English hint: the definitions are in English.
        withTerms(keepRanges(card.hook), explainedIn(card.id))
      )}
    </p>
  );
}

/** Browsers may wrap after an en dash, splitting "1913–76" across lines; a word joiner forbids that. */
function keepRanges(text: string) {
  return text.replace(/(\d)–(\d)/g, "$1–⁠$2");
}

/** Whole of Great Britain in the 220px-high frame, with the pin. */
const MAP_ZOOM = 5;

/**
 * Map, pictures and recordings shown in place, after the answer so a map can't give it away.
 * Everything is hotlinked and loads with the question, so the card does not jump on reveal; offline, a failed image
 * just disappears.
 * Not lazy: in the zero-height preload box lazy loading would hold everything until reveal.
 */
export function Media({ card }: { card: StudyCard }) {
  const [place, setPlace] = useState(0);
  const [broken, setBroken] = useState<string[]>([]);
  const images = card.look?.filter((i) => !broken.includes(i.src));
  const [zoomed, setZoomed] = useState<{ pictures: Picture[]; at: number } | null>(null);
  const mapPhoto = card.map && card.mapPhotos?.[card.map[place]];

  return (
    <>
      {card.map && (
        <div class="media-map">
          {card.map.length > 1 && (
            <div class="chips">
              {card.map.map((q, i) => (
                <button class={i === place ? "active" : ""} onClick={() => setPlace(i)}>
                  📍 {q}
                </button>
              ))}
            </div>
          )}
          <div class="map-frame">
            <iframe
              title={`Map: ${card.map[place]}`}
              // Keyless embed; this is where maps.google.com/maps?output=embed&z=N redirects, minus the redirect.
              // `!6i` is the zoom: Google's own pick is street level, too close to see where the place is.
              src={`https://www.google.com/maps/embed?origin=mfe&pb=!1m3!2m1!1s${encodeURIComponent(card.map[place]).replace(/%20/g, "+")}!6i${MAP_ZOOM}`}
              referrerpolicy="no-referrer-when-downgrade"
            />
            {/* Top right: the embed keeps its place box top left, its zoom buttons and credits along the bottom. */}
            {mapPhoto && !broken.includes(mapPhoto.src) && (
              <button class="zoom map-photo" aria-label={`Enlarge: ${mapPhoto.title}`} onClick={() => setZoomed({ pictures: [mapPhoto], at: 0 })}>
                <img src={mapPhoto.src} alt={mapPhoto.title} style={{ objectPosition: focusOf(mapPhoto.src) }} decoding="async" onError={() => setBroken((b) => [...b, mapPhoto.src])} />
              </button>
            )}
          </div>
          {mapPhoto && !broken.includes(mapPhoto.src) && (
            <p class="photo-caption">
              Photo: {mapPhoto.title}
              <PictureCredit src={mapPhoto.src} />
            </p>
          )}
        </div>
      )}
      {images && images.length > 0 && (
        <div class="media-gallery">
          {images.map((i, at) => (
            <figure>
              <button class="zoom" aria-label={`Enlarge: ${i.title}`} onClick={() => setZoomed({ pictures: images, at })}>
                <img src={i.src} alt={i.title} style={{ objectPosition: focusOf(i.src) }} decoding="async" onError={() => setBroken((b) => [...b, i.src])} />
              </button>
              <figcaption>
                <a href={`https://en.wikipedia.org/wiki/${encodeURIComponent(i.title.replace(/ /g, "_"))}`} target="_blank" rel="noopener">
                  {i.title}
                </a>
                <PictureCredit src={i.src} />
              </figcaption>
            </figure>
          ))}
        </div>
      )}
      {zoomed && <PictureZoom pictures={zoomed.pictures} start={zoomed.at} onClose={() => setZoomed(null)} />}
      {card.audio?.map((a) => (
        <div class="media-audio">
          <audio controls preload="none" src={a.src} />
          <a href={a.page} target="_blank" rel="noopener">
            🎧 {a.title}
          </a>
        </div>
      ))}
      {card.listen && <Player recordings={card.listen} />}
    </>
  );
}

/**
 * An ⓘ after a picture's caption that opens its credit below, so the card stays uncluttered; the zoomed picture shows
 * the credit outright.
 */
function PictureCredit({ src }: { src: string }) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <button class={open ? "credit-toggle on" : "credit-toggle"} aria-expanded={open} aria-label="Picture credit" onClick={() => setOpen(!open)}>
        ⓘ
      </button>
      {open && <CreditLine src={src} />}
    </>
  );
}

/** Author, licence and the file page on Wikimedia, which credit a picture under CC BY, CC BY-SA, OGL and GFDL. */
function CreditLine({ src }: { src: string }) {
  const credit = creditOf(src);
  if (!credit) return null;
  return (
    <span class="credit">
      {credit.author && <>{credit.author} · </>}
      {credit.licenceUrl ? (
        <a href={credit.licenceUrl} target="_blank" rel="noopener">
          {credit.licence}
        </a>
      ) : (
        credit.licence
      )}
      {" · "}
      <a href={credit.page} target="_blank" rel="noopener">
        {credit.page.startsWith("https://en.wikipedia.org/") ? "Wikipedia" : "Wikimedia Commons"}
      </a>
    </span>
  );
}

/**
 * A card's picture over the whole screen. The thumbnail on the card is already loaded, so it shows at once, offline
 * too; Wikimedia's 1280 px copy replaces it once loaded. A file narrower than that has no such copy (Wikimedia doesn't
 * scale up): the request fails and the thumbnail stays. With more than one picture, a swipe, the arrow buttons or the
 * arrow keys go to the next or the previous one, without closing.
 */
function PictureZoom({ pictures, start, onClose }: { pictures: Picture[]; start: number; onClose: () => void }) {
  const [at, setAt] = useState(start);
  const picture = pictures[at];
  // Sharp copies by thumbnail, so going back to a picture doesn't drop to its thumbnail again.
  const [sharp, setSharp] = useState<Record<string, string>>({});
  useEffect(() => {
    const img = new Image();
    img.onload = () => setSharp((s) => ({ ...s, [picture.src]: img.src }));
    img.src = picture.src.replace("/500px-", "/1280px-");
    return () => (img.onload = null);
  }, [picture.src]);
  // Stops at either end rather than wrapping round: the count already says where the learner is.
  const go = (step: 1 | -1) => setAt((i) => Math.max(0, Math.min(pictures.length - 1, i + step)));
  useEffect(() => {
    if (pictures.length < 2) return;
    const onKey = (e: KeyboardEvent) => (e.key === "ArrowRight" ? go(1) : e.key === "ArrowLeft" && go(-1));
    addEventListener("keydown", onKey);
    return () => removeEventListener("keydown", onKey);
  }, [pictures.length]);

  return (
    <Modal class="picture-zoom" label="picture-zoom-title" onClose={onClose}>
      {(close) => (
        // A tap beside the picture closes it too.
        <figure onClick={(e) => e.target === e.currentTarget && close()}>
          <button class="close" aria-label="Close the picture" onClick={close}>
            ✕
          </button>
          {pictures.length > 1 && (
            <>
              <button class="step prev" aria-label="Previous picture" disabled={at === 0} onClick={() => go(-1)}>
                ‹
              </button>
              <button class="step next" aria-label="Next picture" disabled={at === pictures.length - 1} onClick={() => go(1)}>
                ›
              </button>
            </>
          )}
          {/* Keyed, so the next picture starts unzoomed. */}
          <Zoomable key={picture.src} src={sharp[picture.src] ?? picture.src} alt={picture.title} onTap={close} onSwipe={pictures.length > 1 ? go : undefined} />
          <figcaption id="picture-zoom-title">
            {picture.title}
            {pictures.length > 1 && <span class="count"> · {at + 1}/{pictures.length}</span>}
            <CreditLine src={picture.src} />
          </figcaption>
        </figure>
      )}
    </Modal>
  );
}

const MAX_ZOOM = 5;
const DOUBLE_TAP_ZOOM = 2.5;
/** Two taps this close make a double tap; a single tap waits this long before it counts. */
const DOUBLE_TAP_MS = 280;
/** A finger that travels further than this was not tapping. */
const TAP_SLOP_PX = 8;
/** One finger moved this far sideways on the unzoomed image, more across than down, goes to the next picture. */
const SWIPE_PX = 50;

type Point = { x: number; y: number };
type View = { scale: number; x: number; y: number };

/**
 * An image that zooms on its own, the page around it fixed (main.tsx cancels the browser's pinch): pinch or a
 * trackpad pinch (ctrl + wheel) zooms about the fingers, one finger pans a zoomed image, a double tap zooms in or back
 * out. A single tap on the unzoomed image calls `onTap`, after a pause, so it isn't the start of a double tap. A
 * one-finger swipe on the unzoomed image calls `onSwipe`: 1 for the next picture (finger to the left), -1 for the last.
 */
function Zoomable({ src, alt, onTap, onSwipe }: { src: string; alt: string; onTap: () => void; onSwipe?: (step: 1 | -1) => void }) {
  const [view, setView] = useState<View>({ scale: 1, x: 0, y: 0 });
  const img = useRef<HTMLImageElement>(null);
  const pointers = useRef(new Map<number, Point>());
  // The gesture so far: where it started, the view then, whether it is still a tap, and whether a second finger joined.
  const gesture = useRef<{ view: View; mid: Point; dist: number; tap: boolean; multi: boolean; at: number } | null>(null);
  const lastTap = useRef<{ at: number; timer: number } | null>(null);

  // Keeps the image over its frame: zoomed, an edge may come to the frame's edge but not inside it.
  const clamp = (v: View): View => {
    const el = img.current;
    if (!el || v.scale <= 1) return { scale: 1, x: 0, y: 0 };
    const mx = ((v.scale - 1) * el.offsetWidth) / 2;
    const my = ((v.scale - 1) * el.offsetHeight) / 2;
    return { scale: v.scale, x: Math.max(-mx, Math.min(mx, v.x)), y: Math.max(-my, Math.min(my, v.y)) };
  };
  // The view on screen now. Mid-gesture it has moved on from the gesture's starting view, so the image's resting
  // centre comes from the drawn box minus this translation, not the starting one.
  const shown = useRef(view);
  shown.current = view;
  // From the view `from`, to `scale`, keeping the image point that was under `at` under `to` (screen points).
  const zoomAt = (from: View, scale: number, at: Point, to: Point = at): View => {
    const r = img.current!.getBoundingClientRect();
    const centre = { x: r.left + r.width / 2 - shown.current.x, y: r.top + r.height / 2 - shown.current.y };
    const s = Math.max(1, Math.min(MAX_ZOOM, scale));
    const k = s / from.scale;
    return clamp({ scale: s, x: to.x - centre.x - (at.x - centre.x - from.x) * k, y: to.y - centre.y - (at.y - centre.y - from.y) * k });
  };
  const spread = () => {
    const [a, b] = [...pointers.current.values()];
    return b ? { mid: { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }, dist: Math.hypot(a.x - b.x, a.y - b.y) } : { mid: a, dist: 0 };
  };
  const begin = () => {
    const { mid, dist } = spread();
    const multi = pointers.current.size > 1 || !!gesture.current?.multi;
    gesture.current = { view, mid, dist, tap: pointers.current.size === 1 && (gesture.current?.tap ?? true), multi, at: Date.now() };
  };

  const tapped = (at: Point) => {
    const last = lastTap.current;
    if (last && Date.now() - last.at < DOUBLE_TAP_MS) {
      clearTimeout(last.timer);
      lastTap.current = null;
      setView(view.scale > 1 ? { scale: 1, x: 0, y: 0 } : zoomAt(view, DOUBLE_TAP_ZOOM, at));
      return;
    }
    const zoomed = view.scale > 1;
    lastTap.current = { at: Date.now(), timer: window.setTimeout(() => ((lastTap.current = null), !zoomed && onTap()), DOUBLE_TAP_MS) };
  };

  useEffect(() => () => lastTap.current && clearTimeout(lastTap.current.timer), []);

  return (
    <img
      ref={img}
      src={src}
      alt={alt}
      class={view.scale > 1 ? "zoomed" : ""}
      style={{ transform: `translate(${view.x}px, ${view.y}px) scale(${view.scale})` }}
      draggable={false}
      onPointerDown={(e) => {
        // Touch is captured already; a mouse needs it to keep panning once off the image.
        try {
          (e.currentTarget as Element).setPointerCapture(e.pointerId);
        } catch {}
        if (pointers.current.size === 0) gesture.current = null;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        begin();
      }}
      onPointerMove={(e) => {
        if (!pointers.current.has(e.pointerId) || !gesture.current) return;
        pointers.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
        const g = gesture.current;
        const { mid, dist } = spread();
        if (Math.hypot(mid.x - g.mid.x, mid.y - g.mid.y) > TAP_SLOP_PX) g.tap = false;
        if (pointers.current.size >= 2) {
          g.tap = false;
          setView(zoomAt(g.view, (g.view.scale * dist) / g.dist, g.mid, mid));
        } else if (g.view.scale > 1) {
          setView(clamp({ ...g.view, x: g.view.x + mid.x - g.mid.x, y: g.view.y + mid.y - g.mid.y }));
        }
      }}
      onPointerUp={(e) => {
        pointers.current.delete(e.pointerId);
        if (pointers.current.size > 0) return begin();
        const g = gesture.current;
        if (!g) return;
        if (g.tap) return tapped({ x: e.clientX, y: e.clientY });
        const dx = e.clientX - g.mid.x;
        if (onSwipe && !g.multi && view.scale === 1 && Math.abs(dx) > SWIPE_PX && Math.abs(dx) > Math.abs(e.clientY - g.mid.y)) {
          onSwipe(dx < 0 ? 1 : -1);
        }
      }}
      onPointerCancel={(e) => pointers.current.delete(e.pointerId)}
      onWheel={(e) => {
        if (!e.ctrlKey) return;
        e.preventDefault();
        const at = { x: e.clientX, y: e.clientY };
        setView((v) => zoomAt(v, v.scale * Math.exp(-e.deltaY / 100), at));
      }}
    />
  );
}

/**
 * YouTube recordings in one fixed-size frame, preloaded with the question. No click-to-load placeholder: iOS ignores
 * autoplay in a cross-origin frame, so a placeholder meant tapping play twice. youtube-nocookie sets no cookies
 * until a video is played.
 */
function Player({ recordings }: { recordings: NonNullable<StudyCard["listen"]> }) {
  const [current, setCurrent] = useState(0);
  const r = recordings[current];

  return (
    <div class="media-player">
      {recordings.length > 1 && (
        <div class="chips">
          {recordings.map((x, i) => (
            <button class={i === current ? "active" : ""} onClick={() => setCurrent(i)}>
              🎧 {x.title}
            </button>
          ))}
        </div>
      )}
      <iframe
        key={r.video}
        title={r.title}
        src={`https://www.youtube-nocookie.com/embed/${r.video}?rel=0&playsinline=1`}
        allow="encrypted-media; picture-in-picture"
        allowFullScreen
      />
      <a href={`https://www.youtube.com/watch?v=${r.video}`} target="_blank" rel="noopener">
        Open on YouTube
      </a>
    </div>
  );
}
