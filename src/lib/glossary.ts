// Not in src/data itself: every JSON file there is read as a chapter of cards.
import entries from "../data/glossary/terms.json";

/** A term a newcomer may not know, defined only from the handbook's own facts, like a card's hook. */
export interface Term {
  id: string;
  term: string;
  /** Other spellings found in the texts, e.g. a capital at the start of a sentence. */
  also?: string[];
  definition: string;
  /** Section of the official handbook (3rd edition). */
  ref: string;
  /** Cards (hook) and lessons (story) whose own words already explain the term: a tap there would only repeat them. */
  explainedIn?: string[];
}

export const GLOSSARY: Term[] = entries;

/** The terms a card's hook or a lesson's story explains itself, as a `seen` for splitTerms: they get no tap target. */
export function explainedIn(id: string): Set<Term> {
  return new Set(GLOSSARY.filter((t) => t.explainedIn?.includes(id)));
}

const BY_PHRASE = new Map(GLOSSARY.flatMap((t) => [t.term, ...(t.also ?? [])].map((p) => [p, t] as const)));
// Longest first, so a longer phrase is never cut short by a shorter one inside it.
const PHRASES = [...BY_PHRASE.keys()].sort((a, b) => b.length - a.length).map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
const PATTERN = new RegExp(`\\b(${PHRASES.join("|")})\\b`, "g");

export type TextRun = string | { text: string; term: Term };

/**
 * Splits text into plain runs and glossary terms. Only a term's first appearance is marked: one tap target per term
 * is enough, and a paragraph full of them would read as links. `seen` carries that across the runs of one story, and
 * starts with the terms to skip there.
 */
export function splitTerms(text: string, seen: Set<Term> = new Set()): TextRun[] {
  const runs: TextRun[] = [];
  let at = 0;
  for (const m of text.matchAll(PATTERN)) {
    const term = BY_PHRASE.get(m[0])!;
    if (seen.has(term)) continue;
    seen.add(term);
    if (m.index > at) runs.push(text.slice(at, m.index));
    runs.push({ text: m[0], term });
    at = m.index + m[0].length;
  }
  if (at < text.length) runs.push(text.slice(at));
  return runs;
}
