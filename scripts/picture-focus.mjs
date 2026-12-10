// Writes src/lib/picture-focus.json: where to crop each card picture so the faces stay in the thumbnail.
// Run from the repo root on a Mac: node scripts/picture-focus.mjs. Downloads the pictures once into local/faces-cache/.
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

// Every cropped thumbnail (timeline, gallery, map photo) is about 4:3.
const BOX = 4 / 3;
// Faces smaller than this share of the largest one are background crowd, not the subject.
const MAIN_FACE = 0.4;
const CACHE = "local/faces-cache";
const OUT = "src/lib/picture-focus.json";

const pictures = new Set();
for (const file of readdirSync("src/data").filter((f) => f.endsWith(".json"))) {
  for (const card of JSON.parse(readFileSync(join("src/data", file), "utf8"))) {
    for (const p of [...(card.look ?? []), ...Object.values(card.mapPhotos ?? {})]) pictures.add(p.src);
  }
}
// SVG renders are shown whole (object-fit: contain), so there is nothing to crop.
const srcs = [...pictures].filter((s) => !s.includes(".svg.")).sort();

mkdirSync(CACHE, { recursive: true });
const fileOf = (src) => join(CACHE, createHash("sha1").update(src).digest("hex").slice(0, 16));
for (const src of srcs) {
  if (existsSync(fileOf(src))) continue;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(src, { headers: { "User-Agent": "life-in-the-uk-trainer/1.0 (thumbnail crop)" } });
    if (res.ok) {
      writeFileSync(fileOf(src), Buffer.from(await res.arrayBuffer()));
      break;
    }
    if (res.status !== 429 || attempt === 5) throw new Error(`${res.status} ${src}`);
    await new Promise((r) => setTimeout(r, attempt * 5000));
  }
}

const detected = new Map(
  execFileSync("swift", ["scripts/faces.swift", ...srcs.map(fileOf)], { encoding: "utf8", maxBuffer: 1 << 26 })
    .trim()
    .split("\n")
    .map((line) => JSON.parse(line))
    .map((d) => [join(CACHE, d.file), d]),
);

/** object-position along one axis that centres `at` (0..1 of the picture) in the box, clamped to the picture's edge. */
function align(at, picture, box) {
  if (picture <= box + 1e-6) return 50;
  return Math.round(Math.min(1, Math.max(0, (at * picture - box / 2) / (picture - box))) * 100);
}

const focus = {};
for (const src of srcs) {
  const { w, h, faces } = detected.get(fileOf(src));
  if (!faces.length) continue;
  const largest = Math.max(...faces.map((f) => f.h));
  const main = faces.filter((f) => f.h >= MAIN_FACE * largest);
  const top = Math.min(...main.map((f) => f.y));
  const bottom = Math.max(...main.map((f) => f.y + f.h));
  const left = Math.min(...main.map((f) => f.x));
  const right = Math.max(...main.map((f) => f.x + f.w));
  const ratio = w / h;
  // Units: the box is 1 tall and BOX wide, the picture scaled to cover it.
  const x = ratio > BOX ? align((left + right) / 2, ratio, BOX) : 50;
  const y = ratio < BOX ? align((top + bottom) / 2, BOX / ratio, 1) : 50;
  focus[src] = `${x}% ${y}%`;
}
writeFileSync(OUT, JSON.stringify(focus, null, 1) + "\n");
console.log(`${srcs.length} pictures, faces in ${Object.keys(focus).length} → ${OUT}`);
