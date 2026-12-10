import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import { UNITS } from "../data/lessons";
import { explainedIn, GLOSSARY, splitTerms } from "./glossary";

const term = (id: string) => GLOSSARY.find((t) => t.id === id)!;

describe("splitTerms", () => {
  it("marks a term's first appearance only, across the runs of one paragraph", () => {
    // Arrange: a bold run and a plain run of one story beat share `seen`.
    const seen = new Set<ReturnType<typeof term>>();
    // Act
    const bold = splitTerms("the Middle Ages", seen);
    const plain = splitTerms(" end, and the Middle Ages saw the Crusades", seen);
    // Assert
    expect(bold).toEqual(["the ", { text: "Middle Ages", term: term("gl-middle-ages") }]);
    expect(plain).toEqual([" end, and the Middle Ages saw the ", { text: "Crusades", term: term("gl-crusades") }]);
  });

  it("matches another spelling of a term, but not the word inside a longer one", () => {
    expect(splitTerms("The Blitz began.")).toEqual([{ text: "The Blitz", term: term("gl-blitz") }, " began."]);
    // The app's own Blitz mode is not the wartime bombing.
    expect(splitTerms("Cards come back in Blitz.")).toEqual(["Cards come back in Blitz."]);
    expect(splitTerms("the Crusader")).toEqual(["the Crusader"]);
  });

  it("skips a term the text explains itself", () => {
    // Arrange: this card's hint is about the war's length, which the definition would only repeat.
    const seen = explainedIn("h-hundred-years-war");
    // Act
    const runs = splitTerms("The Hundred Years War lasted 116 years, in the Middle Ages.", seen);
    // Assert
    expect(runs).toEqual(["The Hundred Years War lasted 116 years, in the ", { text: "Middle Ages", term: term("gl-middle-ages") }, "."]);
  });

  it("returns text without terms as it is", () => {
    expect(splitTerms("")).toEqual([]);
    expect(splitTerms("No terms here.")).toEqual(["No terms here."]);
  });
});

describe("glossary", () => {
  it.each(GLOSSARY.map((t) => [t.id, t] as const))("%s is well-formed", (_, t) => {
    for (const field of ["term", "definition", "ref"] as const) expect(t[field].trim()).not.toBe("");
    expect(t.id).toMatch(/^gl-[a-z-]+$/);
  });

  it.each(GLOSSARY.flatMap((t) => (t.explainedIn ?? []).map((id) => [t.term, id, t] as const)))(
    "%s is in %s, which explains it",
    (_, id, t) => {
      // A stale entry would hide the term from a text that no longer explains it.
      const card = deck.find((c) => c.id === id);
      const lesson = UNITS.flatMap((u) => u.lessons).find((l) => l.id === id);
      const text = card ? card.hook : (lesson?.story.map((b) => b.text).join(" ") ?? "");
      expect(splitTerms(text).some((run) => typeof run !== "string" && run.term === t)).toBe(true);
    },
  );

  it("has one entry per spelling", () => {
    const phrases = GLOSSARY.flatMap((t) => [t.term, ...(t.also ?? [])]);
    expect(new Set(phrases).size).toBe(phrases.length);
  });
});
