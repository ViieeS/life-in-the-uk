import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import found from "./picture-focus.json";

describe("picture focus", () => {
  it("covers only pictures still on cards", () => {
    // A picture swapped on a card leaves its old crop behind: rerun scripts/picture-focus.mjs.
    const onCards = new Set(deck.flatMap((c) => [...(c.look ?? []), ...Object.values(c.mapPhotos ?? {})]).map((p) => p.src));
    expect(Object.keys(found).filter((src) => !onCards.has(src))).toEqual([]);
  });

  it("is a valid object-position", () => {
    expect(Object.values(found).filter((v) => !/^(100|\d{1,2})% (100|\d{1,2})%$/.test(v))).toEqual([]);
  });
});
