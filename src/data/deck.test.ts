import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { GLOSSARY } from "../lib/glossary";
import { HINT_LANGUAGES, type HintLanguage } from "../lib/hintPacks";
import { asksToChoose } from "../lib/quiz";
import { MERGED_CARDS } from "../lib/storage";
import { CHAPTERS } from "../types";
import { deck } from "./deck";

const ids = new Set(deck.map((c) => c.id));
const readPack = (code: HintLanguage): Record<string, string> => JSON.parse(readFileSync(new URL(`../../public/hints/${code}.json`, import.meta.url), "utf8"));

// Acronym expansions and word-origin claims read as facts, so each one must be checked against the handbook
// and listed here. A backronym ("PROMS = Plenty of Royal Albert Hall…") once slipped through as a mnemonic.
const VERIFIED_EXPANSIONS = new Set(["g-dvla", "g-mot-frequency", "s-bafta"]);
const VERIFIED_ORIGINS = new Set(["h-habeas-corpus", "h-halley", "h-danelaw", "s-turner-prize", "s-turner", "gl-habeas-corpus"]);
const EXPANSION = /\b[A-Z]{2,}\s*=\s*[A-Z][a-z]+(\s+\S+){2,}/;
const ORIGIN = /\b(stands for|short for|named after|comes? from|derived? from|derives from|Latin for|French for|in Latin|literally)\b/i;

describe("deck", () => {
  it("has unique ids", () => {
    expect(ids.size).toBe(deck.length);
  });

  it("has no merged-away card back, and each merge points at a card that exists", () => {
    for (const [from, to] of Object.entries(MERGED_CARDS)) {
      expect(ids.has(from), from).toBe(false);
      expect(ids.has(to), to).toBe(true);
    }
  });

  // A definition is read as a fact like a hook, so it is held to the same checks.
  it.each(GLOSSARY.map((t) => [t.id, t] as const))("glossary %s makes no unchecked expansion or origin claim", (_, t) => {
    if (EXPANSION.test(t.definition)) expect(VERIFIED_EXPANSIONS, `unverified acronym expansion: ${t.definition}`).toContain(t.id);
    if (ORIGIN.test(t.definition)) expect(VERIFIED_ORIGINS, `unverified origin claim: ${t.definition}`).toContain(t.id);
  });

  it.each(deck.map((c) => [c.id, c] as const))("%s is well-formed", (_, card) => {
    expect(Object.keys(CHAPTERS)).toContain(card.chapter);
    for (const field of ["front", "back", "hook", "topic", "ref"] as const) expect(card[field].trim()).not.toBe("");
    expect(card.year === undefined).toBe(card.event === undefined);
    if (card.kind === "concept") expect(card.distractors?.length ?? 0).toBeGreaterThanOrEqual(3);
    // Auto-picked options could include a second true answer ("Which of these actors won an Oscar?").
    if (asksToChoose(card)) expect(card.distractors?.length ?? 0, "shows options, needs 3 hand-picked distractors").toBeGreaterThanOrEqual(3);
    for (const other of card.confusableWith ?? []) expect(ids.has(other), `unknown confusable ${other}`).toBe(true);
    for (const d of card.distractors ?? []) expect(d.toLowerCase()).not.toBe(card.back.toLowerCase());
    for (const q of card.map ?? []) expect(q.trim()).not.toBe("");
    for (const q of Object.keys(card.mapPhotos ?? {})) expect(card.map, `photo for a place not on the map: ${q}`).toContain(q);
    for (const l of card.listen ?? []) {
      expect(l.title.trim()).not.toBe("");
      expect(l.video).toMatch(/^[\w-]{11}$/);
    }
    // Hotlinked only: media files are never committed to the repo.
    for (const m of [...(card.look ?? []), ...Object.values(card.mapPhotos ?? {}), ...(card.audio ?? [])]) expect(m.src).toMatch(/^https:\/\/(upload|thumb)\.wikimedia\.org\//);
    if (EXPANSION.test(card.hook)) expect(VERIFIED_EXPANSIONS, `unverified acronym expansion: ${card.hook}`).toContain(card.id);
    if (ORIGIN.test(card.hook)) expect(VERIFIED_ORIGINS, `unverified origin claim: ${card.hook}`).toContain(card.id);
  });
});

describe("hint packs", () => {
  it.each(HINT_LANGUAGES.map((l) => [l.code] as const))("%s has hints only for cards in the deck, none empty", (code) => {
    const pack = readPack(code);
    for (const [id, hint] of Object.entries(pack)) {
      expect(ids, `hint for a card not in the deck: ${id}`).toContain(id);
      expect(hint.trim()).not.toBe("");
    }
  });

  // The Russian hint explains the card's own facts: it may repeat an origin only where the hook's is verified.
  // "не (обязательно) означает" warns against a wrong reading; it claims no meaning.
  it.each(Object.entries(readPack("ru")))("ru %s claims no unverified origin", (id, hint) => {
    if (/назван\S* в честь|происходит от|(?<!не (обязательно )?)означает|расшифровыва/i.test(hint))
      expect(VERIFIED_ORIGINS, `unverified origin claim in a Russian hint: ${hint}`).toContain(id);
  });
});
