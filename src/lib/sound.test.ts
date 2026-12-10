import { readdirSync, readFileSync } from "node:fs";
import { afterEach, describe, expect, it, vi } from "vitest";
import { finishSound } from "./sound";

describe("finishSound", () => {
  it("picks the sound by the share right on the first try, boundaries included in the higher band", () => {
    expect(finishSound(1)).toBe("finish-great");
    expect(finishSound(0.8)).toBe("finish-great");
    expect(finishSound(0.79)).toBe("finish-ok");
    expect(finishSound(0.5)).toBe("finish-ok");
    expect(finishSound(0.49)).toBe("finish-poor");
    expect(finishSound(0)).toBe("finish-poor");
  });
});

/**
 * A Web Audio stand-in: a decoded buffer is the URL it was fetched from, and each sound started is recorded with the
 * node it reached, so a test sees what would have played and where.
 */
function fakeAudio({ failFirstFetch = false } = {}) {
  const played: { url: string; volume: number; to: unknown; context: number }[] = [];
  const contexts: FakeContext[] = [];
  const speakers = { speakers: true };
  let created = 0;
  let fetches = 0;
  class FakeContext {
    state = "running";
    id = contexts.length;
    destination = speakers;
    constructor() {
      created++;
      contexts.push(this);
    }
    close() {
      this.state = "closed";
      return Promise.resolve();
    }
    resume() {
      this.state = "running";
      return Promise.resolve();
    }
    decodeAudioData(data: { url: string }) {
      return Promise.resolve(data.url);
    }
    createGain() {
      const gain = { gain: { value: 1 }, to: undefined as unknown, connect: (n: unknown) => ((gain.to = n), n) };
      return gain;
    }
    createBufferSource() {
      const context = this.id;
      const source = {
        buffer: "",
        gain: undefined as ReturnType<FakeContext["createGain"]> | undefined,
        connect: (g: ReturnType<FakeContext["createGain"]>) => ((source.gain = g), g),
        start: () => played.push({ url: source.buffer, volume: source.gain!.gain.value, to: source.gain!.to, context }),
      };
      return source;
    }
  }
  vi.stubGlobal("AudioContext", FakeContext);
  vi.stubGlobal("fetch", (url: string) => {
    fetches++;
    if (failFirstFetch && fetches === 1) return Promise.reject(new Error("offline"));
    // Bytes the module copies before decoding, as decodeAudioData takes them over.
    return Promise.resolve({ arrayBuffer: () => Promise.resolve({ url, slice: () => ({ url }) }) });
  });
  return { played, speakers, contexts, created: () => created };
}

// playSound keeps its context and loaded sounds for the page's life, so every test starts from a fresh module.
async function freshSound() {
  vi.resetModules();
  return import("./sound");
}

describe("playSound", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("plays the asked-for sound through a gain into the speakers", async () => {
    // Arrange
    const audio = fakeAudio();
    const { playSound } = await freshSound();
    // Act
    playSound("wrong");
    // Assert
    await vi.waitFor(() => expect(audio.played).toHaveLength(1));
    expect(audio.played[0].url).toMatch(/wrong\.wav/);
    expect(audio.played[0].volume).toBe(0.6);
    expect(audio.played[0].to).toBe(audio.speakers);
  });

  it("reuses one context and the loaded sounds on later taps", async () => {
    const audio = fakeAudio();
    const { playSound } = await freshSound();
    playSound("right");
    playSound("finish-great");
    await vi.waitFor(() => expect(audio.played).toHaveLength(2));
    expect(audio.played.map((p) => p.url.match(/[\w-]+\.wav/)![0])).toEqual(["right.wav", "finish-great.wav"]);
    expect(audio.created()).toBe(1);
  });

  it("replaces a context iOS left interrupted after a call, so the sound plays on the tap, not later", async () => {
    // Arrange
    const audio = fakeAudio();
    const { playSound } = await freshSound();
    playSound("right");
    await vi.waitFor(() => expect(audio.played).toHaveLength(1));
    audio.contexts[0].state = "interrupted";
    // Act
    playSound("wrong");
    // Assert
    await vi.waitFor(() => expect(audio.played).toHaveLength(2));
    expect(audio.played[1].context).toBe(1);
    expect(audio.contexts.map((c) => c.state)).toEqual(["closed", "running"]);
  });

  it("closes the context when the app goes to the background, and makes a new one on the next tap", async () => {
    // Arrange: a document that reports its visibility listener.
    let onVisibility = () => {};
    const doc = { hidden: false, addEventListener: (_: string, f: () => void) => (onVisibility = f) };
    vi.stubGlobal("document", doc);
    const audio = fakeAudio();
    const { playSound } = await freshSound();
    playSound("right");
    await vi.waitFor(() => expect(audio.played).toHaveLength(1));
    // Act
    doc.hidden = true;
    onVisibility();
    doc.hidden = false;
    playSound("wrong");
    // Assert
    await vi.waitFor(() => expect(audio.played).toHaveLength(2));
    expect(audio.contexts.map((c) => c.state)).toEqual(["closed", "running"]);
    expect(audio.played[1].context).toBe(1);
  });

  it("retries a sound that failed to load on the next tap", async () => {
    // Arrange: the first fetch is "right", made while offline.
    const audio = fakeAudio({ failFirstFetch: true });
    vi.spyOn(console, "warn").mockImplementation(() => {});
    const { playSound } = await freshSound();
    playSound("right");
    await vi.waitFor(() => expect(console.warn).toHaveBeenCalled());
    // Act
    playSound("right");
    // Assert
    await vi.waitFor(() => expect(audio.played).toHaveLength(1));
    expect(audio.played[0].url).toMatch(/right\.wav/);
  });

  it("stays silent when sound is off, without even starting the audio context", async () => {
    const audio = fakeAudio();
    const { playSound, setSoundEnabled } = await freshSound();
    setSoundEnabled(false);
    playSound("right");
    expect(audio.created()).toBe(0);
  });

  it("stays silent when sound is switched off while the first load is under way", async () => {
    const audio = fakeAudio();
    const { playSound, setSoundEnabled } = await freshSound();
    playSound("right");
    setSoundEnabled(false);
    await new Promise((r) => setTimeout(r, 10));
    expect(audio.played).toHaveLength(0);
  });
});

/** The samples of a 16-bit PCM WAV, scaled to -1..1; throws on any other format. */
function wavSamples(file: Buffer): { rate: number; samples: number[] } {
  expect(file.toString("ascii", 0, 4) + file.toString("ascii", 8, 12)).toBe("RIFFWAVE");
  let rate = 0;
  for (let at = 12; at < file.length; ) {
    const id = file.toString("ascii", at, at + 4);
    const size = file.readUInt32LE(at + 4);
    if (id === "fmt ") {
      expect({ format: file.readUInt16LE(at + 8), bits: file.readUInt16LE(at + 22) }).toEqual({ format: 1, bits: 16 });
      expect(file.readUInt16LE(at + 10)).toBe(1);
      rate = file.readUInt32LE(at + 12);
    }
    if (id === "data") {
      const data = file.subarray(at + 8, at + 8 + size);
      return { rate, samples: Array.from({ length: size / 2 }, (_, i) => data.readInt16LE(i * 2) / 32768) };
    }
    at += 8 + size + (size % 2);
  }
  throw new Error("no data chunk");
}

describe("sound files", () => {
  const dir = new URL("../assets/sounds/", import.meta.url);
  const files = readdirSync(dir);

  it("include one file for every sound", () => {
    expect(files.sort()).toEqual([
      "arts.wav",
      "battle.wav",
      "crown.wav",
      "finish-great.wav",
      "finish-ok.wav",
      "finish-poor.wav",
      "intrigue.wav",
      "law.wav",
      "right.wav",
      "vote.wav",
      "wrong.wav",
    ]);
  });

  // Set by ear: a long jingle sounds louder than a short knock at the same peak, and the knife is a quiet sound.
  const QUIETER: Record<string, number> = { "arts.wav": -4.5, "crown.wav": -15, "intrigue.wav": -6 };

  it.each(files)("%s peaks at its level and starts on the tap", (name) => {
    const { rate, samples } = wavSamples(readFileSync(new URL(name, dir)));
    const peakDb = 20 * Math.log10(Math.max(...samples.map(Math.abs)));
    const onsetMs = (samples.findIndex((s) => Math.abs(s) > 0.01) / rate) * 1000;
    // One peak for the rest, so no sound is quieter than the others by accident (finish-poor once sat at -8.3).
    expect(peakDb).toBeCloseTo(QUIETER[name] ?? -3, 0);
    // A sound that starts late reads as lag on the answer: the reason these are WAV, not MP3.
    expect(onsetMs).toBeGreaterThanOrEqual(0);
    expect(onsetMs).toBeLessThan(10);
  });
});
