import arts from "../assets/scenes/arts.webp";
import battle from "../assets/scenes/battle.webp";
import crown from "../assets/scenes/crown.webp";
import generic from "../assets/scenes/generic.webp";
import intrigue from "../assets/scenes/intrigue.webp";
import law from "../assets/scenes/law.webp";
import vote from "../assets/scenes/vote.webp";
import wrong from "../assets/scenes/wrong.webp";
import type { CardScene, StudyCard } from "../types";
import type { Sound } from "./sound";

/** Strips of 8 frames, 128 px square, left to right; the last frame is the pose that stays. */
export const SCENE_IMAGES = { arts, battle, crown, generic, intrigue, law, vote, wrong };
export type Scene = keyof typeof SCENE_IMAGES;

/** What an answer sounds like: its scene's own sound, or the plain right or wrong one when it plays no scene. */
export function answerSound(scene: Scene | undefined, right: boolean): Sound {
  if (scene === "generic" || !scene) return right ? "right" : "wrong";
  return scene;
}

/**
 * Topics whose every card fits one scene. Battles and plots sit inside mixed topics ("The Second World War" also holds
 * penicillin), so those cards name their scene themselves.
 */
export const TOPIC_SCENES: Record<string, CardScene> = {
  "The monarchy": "crown",
  Courts: "law",
  "The law": "law",
  Police: "law",
  Rights: "law",
  Parliament: "vote",
  Voting: "vote",
  Elections: "vote",
  "The government": "vote",
  "Devolved governments": "vote",
  "British democracy": "vote",
  "The Speaker": "vote",
  "The House of Commons": "vote",
  "Local government": "vote",
  "Women's rights": "vote",
  Music: "arts",
  Literature: "arts",
  Poetry: "arts",
  Theatre: "arts",
  Art: "arts",
  Film: "arts",
  "Shakespeare quotes": "arts",
};

export function sceneFor(card: StudyCard): CardScene | undefined {
  return card.scene ?? TOPIC_SCENES[card.topic];
}

/** A right answer without a theme plays the generic scene once in this many: every answer would slow a lesson. */
export const GENERIC_EVERY = 2;
/** A themed scene skips a right answer if it played on one of this many before it. */
export const THEME_GAP = 2;

/** Which scene, if any, each answer of one lesson plays. */
export type ScenePacer = (card: StudyCard, right: boolean) => Scene | undefined;

/**
 * A wrong answer always plays its scene. A themed one plays whenever its card comes up, since it ties the scene to that
 * fact, but not again right after itself: a battle among kings stands out, a gavel on every question of the law unit
 * says nothing and wears thin.
 */
export function scenePacer(): ScenePacer {
  let plain = 0;
  const recent: (Scene | undefined)[] = [];
  return (card, right) => {
    if (!right) return "wrong";
    const theme = sceneFor(card);
    // The first plain right answer of a lesson plays one.
    const scene = theme ? (recent.includes(theme) ? undefined : theme) : plain++ % GENERIC_EVERY ? undefined : "generic";
    recent.push(scene);
    if (recent.length > THEME_GAP) recent.shift();
    return scene;
  };
}
