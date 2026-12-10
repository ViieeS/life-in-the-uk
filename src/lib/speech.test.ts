import { describe, expect, it, vi } from "vitest";
import { spokenQuestion } from "./speech";

describe("spokenQuestion", () => {
  it("reads the question, then each option as its own sentence", () => {
    expect(spokenQuestion("What is Lent?", ["The 40 days before Easter", "1679"])).toBe("What is Lent? The 40 days before Easter. 1679.");
  });

  it("reads a true-or-false question with its claim, not the True and False buttons", () => {
    expect(spokenQuestion("Who wrote The Planets?", [], "Edward Elgar")).toBe("Who wrote The Planets? True or false: Edward Elgar.");
  });

  it("doesn't double a full stop the text already has", () => {
    expect(spokenQuestion("Name the house.", ["Lancaster."])).toBe("Name the house. Lancaster.");
  });
});

describe("onSpeaking", () => {
  // A fake engine: the test decides when an utterance ends, as the device would.
  class Utterance { text: string; lang = ""; voice = null; onend: (() => void) | null = null; onerror: (() => void) | null = null; constructor(t: string) { this.text = t; } }
  const spoken: Utterance[] = [];
  const engine = { speak: (u: Utterance) => spoken.push(u), cancel: () => {}, getVoices: () => [] };

  it("tells the button when reading starts, and ends only when the current utterance ends", async () => {
    vi.stubGlobal("speechSynthesis", engine);
    vi.stubGlobal("SpeechSynthesisUtterance", Utterance);
    const { speak, stopSpeaking, onSpeaking } = await import("./speech");
    const seen: boolean[] = [];
    const off = onSpeaking((on) => seen.push(on));

    speak("first");
    speak("second");
    spoken[0].onend!(); // the cut-off first utterance ending must not switch the button off
    expect(seen.at(-1)).toBe(true);
    spoken[1].onend!();
    expect(seen.at(-1)).toBe(false);
    speak("third");
    stopSpeaking();
    expect(seen.at(-1)).toBe(false);

    off();
    vi.unstubAllGlobals();
  });
});
