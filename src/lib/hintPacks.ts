import { useEffect, useState } from "preact/hooks";

/**
 * Hint languages beyond English. A pack is `public/hints/<code>.json` (card id → hint): it is not precached, so only
 * a learner who turns a language on downloads it, and the service worker keeps it for offline use (vite.config.ts).
 */
export const HINT_LANGUAGES = [{ code: "ru", name: "Русский", english: "Russian" }] as const;

export type HintLanguage = (typeof HINT_LANGUAGES)[number]["code"];

export function isHintLanguage(value: unknown): value is HintLanguage {
  return HINT_LANGUAGES.some((l) => l.code === value);
}

export function englishName(code: HintLanguage): string {
  return HINT_LANGUAGES.find((l) => l.code === code)!.english;
}

export type HintPack =
  | { status: "off" }
  | { status: "loading"; language: HintLanguage }
  | { status: "ready"; language: HintLanguage; hints: Record<string, string> }
  | { status: "failed"; language: HintLanguage };

let pack: HintPack = { status: "off" };
const listeners = new Set<(p: HintPack) => void>();

function publish(next: HintPack) {
  pack = next;
  for (const f of listeners) f(next);
}

async function download(language: HintLanguage) {
  publish({ status: "loading", language });
  let next: HintPack;
  try {
    const res = await fetch(`/hints/${language}.json`);
    next = res.ok ? { status: "ready", language, hints: (await res.json()) as Record<string, string> } : { status: "failed", language };
  } catch {
    next = { status: "failed", language };
  }
  // The learner may have switched language while this one was downloading.
  if (pack.status === "loading" && pack.language === language) publish(next);
}

/** Follows the setting: downloads the chosen pack (or takes it from the offline cache), or drops it. */
export function setHintLanguage(language: HintLanguage | null): void {
  if (language === null) return publish({ status: "off" });
  if (pack.status !== "off" && pack.status !== "failed" && pack.language === language) return;
  void download(language);
}

/** Tries a failed download again. */
export function retryHintPack(): void {
  if (pack.status === "failed") void download(pack.language);
}

export function useHintPack(): HintPack {
  const [current, setCurrent] = useState(pack);
  useEffect(() => {
    listeners.add(setCurrent);
    setCurrent(pack);
    return () => void listeners.delete(setCurrent);
  }, []);
  return current;
}
