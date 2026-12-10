import { describe, expect, it } from "vitest";
import { deck } from "../data/deck";
import { answerSound, SCENE_IMAGES, scenePacer, TOPIC_SCENES } from "./scenes";

const card = (id: string) => deck.find((c) => c.id === id)!;

describe("scenes", () => {
  it("names only scenes that exist, and only topics that exist", () => {
    for (const c of deck) if (c.scene) expect(Object.keys(SCENE_IMAGES), c.id).toContain(c.scene);
    const topics = new Set(deck.map((c) => c.topic));
    for (const t of Object.keys(TOPIC_SCENES)) expect(topics, t).toContain(t);
  });

  it("plays a wrong answer's scene every time and the generic one on every other plain right answer", () => {
    // Arrange: a card with no theme.
    const pace = scenePacer();
    const plain = card("h-land-bridge");

    // Act
    const scenes = [pace(plain, true), pace(plain, false), pace(plain, true), pace(plain, true), pace(plain, false)];

    // Assert
    expect(scenes).toEqual(["generic", "wrong", undefined, "generic", "wrong"]);
  });

  it("plays a theme on every card of it, but not again within two right answers", () => {
    // Arrange: a battle between plain cards, then a run of law cards as in the law unit.
    const pace = scenePacer();
    const [battle, plain, law] = [card("h-agincourt"), card("h-land-bridge"), card("g-judiciary")];

    // Act
    const mixed = [battle, plain, battle, plain, plain, battle].map((c) => pace(c, true));
    const laws = [law, law, law, law, law].map((c) => pace(c, true));

    // Assert
    expect(mixed).toEqual(["battle", "generic", undefined, undefined, "generic", "battle"]);
    expect(laws).toEqual(["law", undefined, undefined, "law", undefined]);
  });

  it("sounds like its scene, or plain right and wrong without a themed one", () => {
    expect(answerSound("battle", true)).toBe("battle");
    expect(answerSound("wrong", false)).toBe("wrong");
    expect(answerSound("generic", true)).toBe("right");
    expect(answerSound(undefined, true)).toBe("right");
    expect(answerSound(undefined, false)).toBe("wrong");
  });

  it("takes the card's own scene, then its topic's, then the generic one", () => {
    // Arrange: a battle inside "The Middle Ages", a vote topic, and a topic with no scene.
    const pick = (id: string) => scenePacer()(card(id), true);

    // Act and assert
    expect(pick("h-agincourt")).toBe("battle");
    expect(pick(deck.find((c) => c.topic === "Voting")!.id)).toBe("vote");
    expect(pick("h-land-bridge")).toBe("generic");
  });
});
