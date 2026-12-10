// Questions read aloud with the browser's own speech synthesis: no files, works offline with the device's voices.
// A British voice when the device has one, so names and places sound as they will be heard in the UK.

/** The question as it is read: the question, then the claim to judge or the options, each its own sentence. */
export function spokenQuestion(front: string, options: string[] = [], claim?: string): string {
  const sentence = (s: string) => (/[.?!]$/.test(s) ? s : `${s}.`);
  if (claim !== undefined) return `${sentence(front)} True or false: ${sentence(claim)}`;
  return [front, ...options].map(sentence).join(" ");
}

export const canSpeak = () => typeof speechSynthesis !== "undefined" && typeof SpeechSynthesisUtterance !== "undefined";

function britishVoice(): SpeechSynthesisVoice | undefined {
  const voices = speechSynthesis.getVoices();
  return voices.find((v) => v.lang.replace("_", "-") === "en-GB") ?? voices.find((v) => v.lang.startsWith("en"));
}

// The utterance being read, so the speaker button can show it. A cut-off utterance still fires its end event, often
// after the next one started, so only the current one's end means reading stopped.
let current: SpeechSynthesisUtterance | null = null;
const listeners = new Set<(speaking: boolean) => void>();
function setCurrent(u: SpeechSynthesisUtterance | null) {
  current = u;
  for (const f of listeners) f(u !== null);
}

/** Calls `f` whenever reading starts or stops; returns the unsubscribe. */
export function onSpeaking(f: (speaking: boolean) => void): () => void {
  listeners.add(f);
  return () => listeners.delete(f);
}

/** Reads `text`, cutting off whatever was being read. */
export function speak(text: string) {
  if (!canSpeak()) return;
  speechSynthesis.cancel();
  const u = new SpeechSynthesisUtterance(text);
  u.lang = "en-GB";
  const voice = britishVoice();
  if (voice) u.voice = voice;
  u.onend = u.onerror = () => {
    if (current === u) setCurrent(null);
  };
  setCurrent(u);
  speechSynthesis.speak(u);
}

export function stopSpeaking() {
  if (!canSpeak()) return;
  speechSynthesis.cancel();
  if (current) setCurrent(null);
}

// Mirrors the saved setting (App keeps it in step), like the sounds.
let enabled = false;
// iOS speaks without a tap only once something was spoken from one; a silent utterance on the first tap unlocks it.
let unlocked = false;
function unlock() {
  if (unlocked || !canSpeak()) return;
  unlocked = true;
  speechSynthesis.speak(new SpeechSynthesisUtterance(""));
}

export function setReadAloud(on: boolean) {
  enabled = on;
  if (on && !unlocked && typeof document !== "undefined") document.addEventListener("pointerdown", unlock, { once: true, capture: true });
}

/** Reads a question as it appears, when the learner turned reading aloud on. */
export function readAloud(text: string) {
  if (enabled) speak(text);
}
