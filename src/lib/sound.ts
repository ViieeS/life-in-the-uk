// All CC0, trimmed and normalised to a -3 dBFS peak:
// right, wrong — Kenney "Interface Sounds" confirmation_001, question_002;
// finish-great — "Computer Chimes - Logged In" by TheAtomicBrain (freesound.org/s/351880);
// finish-ok — "jingle3" by soneproject (freesound.org/s/255102);
// finish-poor — Kenney "Digital Audio" lowThreeTone;
// the answer scenes: battle — "20 sword sound effects" by StarNinjas, sword_clash.1 (opengameart.org/content/20-sword-sound-effects-attacks-and-clashes);
// intrigue, vote — Kenney "RPG Audio" drawKnife2, dropLeather; law — Kenney "Impact Sounds" impactPlank_medium_002;
// crown, arts — Kenney "Music Jingles" jingles_NES12, jingles_PIZZI10. The long jingles peak lower (-15, -4.5 dBFS)
// and the knife at -6, so none sounds louder than the short knocks.
// WAV rather than MP3: an MP3 starts with encoder padding, and the sound must land on the tap.
import arts from "../assets/sounds/arts.wav";
import battle from "../assets/sounds/battle.wav";
import crown from "../assets/sounds/crown.wav";
import finishGreat from "../assets/sounds/finish-great.wav";
import finishOk from "../assets/sounds/finish-ok.wav";
import finishPoor from "../assets/sounds/finish-poor.wav";
import intrigue from "../assets/sounds/intrigue.wav";
import law from "../assets/sounds/law.wav";
import right from "../assets/sounds/right.wav";
import vote from "../assets/sounds/vote.wav";
import wrong from "../assets/sounds/wrong.wav";

const URLS = {
  right,
  wrong,
  "finish-great": finishGreat,
  "finish-ok": finishOk,
  "finish-poor": finishPoor,
  arts,
  battle,
  crown,
  intrigue,
  law,
  vote,
};
export type Sound = keyof typeof URLS;

/** The end-of-lesson sound for the share of cards right on the first try. */
export function finishSound(share: number): Sound {
  return share >= 0.8 ? "finish-great" : share >= 0.5 ? "finish-ok" : "finish-poor";
}

// Web Audio rather than <audio>: once a tap has started the context, it can play later without one. A timed
// checkpoint question sounds "wrong" when its time runs out, and Safari refuses <audio>.play() outside a tap.
//
// iOS can leave a context unable to play: "interrupted" after a call, or broken after the background. Instead of coaxing
// it back, a sound that finds the context not running replaces it; sounds come from taps, where a new one may start.
let ctx: AudioContext | undefined;
/** The files, fetched once for the page. Each context decodes its own copies, so nothing outlives a broken context. */
const files = new Map<Sound, Promise<ArrayBuffer>>();
let buffers = new Map<Sound, Promise<AudioBuffer>>();
// Mirrors the saved setting (App keeps it in step), so the views can call playSound without knowing about it.
let enabled = true;

export function setSoundEnabled(on: boolean) {
  enabled = on;
}

function closeContext() {
  ctx?.close().catch(() => {});
  ctx = undefined;
}

// A context kept through the background is the one iOS most often breaks; the next tap makes a new one.
if (typeof document !== "undefined") document.addEventListener("visibilitychange", () => document.hidden && closeContext());

function buffer(c: AudioContext, sound: Sound): Promise<AudioBuffer> {
  if (!buffers.has(sound)) {
    if (!files.has(sound)) {
      const loading = fetch(URLS[sound]).then((r) => r.arrayBuffer());
      // A failed load is forgotten, so the next tap retries it once the connection is back.
      loading.catch(() => files.delete(sound));
      files.set(sound, loading);
    }
    // decodeAudioData takes the bytes over, so it gets a copy.
    const decoding = files.get(sound)!.then((bytes) => c.decodeAudioData(bytes.slice(0)));
    decoding.catch(() => buffers.delete(sound));
    buffers.set(sound, decoding);
  }
  return buffers.get(sound)!;
}

/** Plays a sound, unless sound is off. The first call must come from a tap: browsers start audio only inside one. */
export function playSound(sound: Sound) {
  if (!enabled) return;
  if (ctx?.state !== "running") {
    closeContext();
    // "ambient" on iOS: obeys the silent switch and mixes with the learner's music instead of pausing it.
    const session = (navigator as { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "ambient";
    ctx = new AudioContext();
    // Some browsers create it paused even in a tap; outside one this fails, and the sound is lost with the context.
    ctx.resume().catch(() => {});
    buffers = new Map();
  }
  const c = ctx;
  // Loaded ahead, so the first sound of each kind isn't late.
  for (const s of Object.keys(URLS) as Sound[]) buffer(c, s).catch(() => {});
  buffer(c, sound).then(
    (loaded) => {
      // Checked again: sound may have been switched off, or the context replaced, while the first load was under way.
      if (!enabled || c !== ctx) return;
      const source = c.createBufferSource();
      const gain = c.createGain();
      gain.gain.value = 0.6;
      source.buffer = loaded;
      source.connect(gain).connect(c.destination);
      source.start();
    },
    // A sound that fails to load is lost, not fatal: the answer still counts.
    (error) => console.warn(`sound ${sound} failed to load`, error),
  );
}
