import type { Unit } from "../types";

// One file per unit, in handbook order (the number in the name). A file outside this folder would be read as cards.
const files = import.meta.glob<Unit>("./lessons/*.json", { eager: true, import: "default" });

export const UNITS: Unit[] = Object.keys(files)
  .sort()
  .map((f) => files[f]);
