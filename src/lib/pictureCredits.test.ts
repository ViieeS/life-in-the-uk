import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import found from "./picture-credits.json";
import { creditsDue, fileName } from "./pictureCredits";

const onCards = new Set(deck.flatMap((c) => [...(c.look ?? []), ...Object.values(c.mapPhotos ?? {})]).map((p) => p.src));

describe("picture credits", () => {
  it("cover every picture on a card", () => {
    // A picture added or swapped on a card has no credit yet: run scripts/picture-credits.mjs.
    expect([...onCards].filter((src) => !(src in found))).toEqual([]);
  });

  it("cover only pictures still on cards", () => {
    expect(Object.keys(found).filter((src) => !onCards.has(src))).toEqual([]);
  });

  it("name a licence and link the file page", () => {
    const bad = Object.entries(found).filter(
      ([, c]) => !c.licence || !/^https:\/\/(commons\.wikimedia|en\.wikipedia)\.org\/wiki\/File:/.test(c.page),
    );
    expect(bad).toEqual([]);
  });

  it("list every picture whose licence asks for a credit, and no public domain one", () => {
    const due = creditsDue();
    expect(due.filter((c) => /^(Public domain|PD|CC0)$/.test(c.licence))).toEqual([]);
    expect(due.length).toBe(Object.values(found).filter((c) => /^(CC BY|OGL|GFDL|Attribution)/.test(c.licence)).length);
    expect(due.every((c) => fileName(c) && !fileName(c).includes("File:"))).toBe(true);
  });
});
