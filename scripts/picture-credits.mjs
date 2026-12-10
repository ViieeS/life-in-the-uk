// Writes src/lib/picture-credits.json: author, licence and file page of every card picture, from the Wikimedia API.
// Run from the repo root after adding or swapping `look` or `mapPhotos`: node scripts/picture-credits.mjs.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const OUT = "src/lib/picture-credits.json";
const USER_AGENT = "life-in-the-uk-trainer/1.0 (picture credits)";
// The API's limit on titles per query.
const BATCH = 50;

const srcs = new Set();
for (const file of readdirSync("src/data").filter((f) => f.endsWith(".json"))) {
  for (const card of JSON.parse(readFileSync(join("src/data", file), "utf8"))) {
    for (const p of [...(card.look ?? []), ...Object.values(card.mapPhotos ?? {})]) srcs.add(p.src);
  }
}

/** The wiki that hosts a picture and its file name: …/wikipedia/<wiki>/[thumb/]a/ab/<name>[/<width>px-<name>]. */
function fileOf(src) {
  const m = src.match(/^https:\/\/(?:upload|thumb)\.wikimedia\.org\/wikipedia\/(commons|en)\/(?:thumb\/)?[0-9a-f]\/[0-9a-f]{2}\/([^/]+)/);
  if (!m) throw new Error(`not a Wikimedia picture: ${src}`);
  return { wiki: m[1], name: decodeURIComponent(m[2]).replace(/_/g, " ") };
}

// Files whose licence template has no machine-readable licence; the value restates the file page.
const LICENCE_OVERRIDES = {
  // {{AIP}}: free to use with credit to the AIP Emilio Segrè Visual Archives (Category:Attribution only license).
  "File:Sir Bernard Lovell.jpg": { LicenseShortName: { value: "Attribution" }, AttributionRequired: { value: "true" } },
};

const API = { commons: "https://commons.wikimedia.org/w/api.php", en: "https://en.wikipedia.org/w/api.php" };

/** The API answers 429 to bursts: a pause between queries, and a longer one before each retry. */
async function get(url) {
  for (let attempt = 1; ; attempt++) {
    await new Promise((r) => setTimeout(r, attempt === 1 ? 1000 : attempt * 15000));
    const res = await fetch(url, { headers: { "User-Agent": USER_AGENT } });
    if (res.ok) return res.json();
    if (res.status !== 429 || attempt === 5) throw new Error(`${res.status} ${url}`);
  }
}

/** extmetadata by file name, for names on one wiki. Follows the API's normalisation and redirects back to the name asked. */
async function metadata(wiki, names) {
  const found = new Map();
  for (let i = 0; i < names.length; i += BATCH) {
    const batch = names.slice(i, i + BATCH);
    const url = new URL(API[wiki]);
    url.search = new URLSearchParams({
      action: "query",
      format: "json",
      formatversion: "2",
      redirects: "1",
      prop: "imageinfo",
      iiprop: "extmetadata",
      iiextmetadatafilter: "Artist|LicenseShortName|LicenseUrl|AttributionRequired|Attribution",
      titles: batch.map((n) => `File:${n}`).join("|"),
    }).toString();
    const { query } = await get(url);
    const renamed = new Map([...(query.normalized ?? []), ...(query.redirects ?? [])].map((r) => [r.to, r.from]));
    const asked = (title) => {
      let t = title;
      while (renamed.has(t)) t = renamed.get(t);
      return t.replace(/^File:/, "");
    };
    for (const page of query.pages) {
      const meta = page.imageinfo?.[0]?.extmetadata;
      if (!meta) throw new Error(`no metadata for ${page.title} on ${wiki}`);
      found.set(asked(page.title), { title: page.title, meta });
    }
  }
  return found;
}

/** Artist and Attribution come as HTML; the card shows plain text. */
function text(html) {
  return html
    ?.replace(/<[^>]*>/g, " ")
    .replace(/&#(\d+);/g, (_, n) => String.fromCodePoint(Number(n)))
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#039;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/\s+/g, " ")
    .trim();
}

const files = [...srcs].map((src) => ({ src, ...fileOf(src) }));
const byWiki = {};
for (const wiki of Object.keys(API)) {
  byWiki[wiki] = await metadata(wiki, [...new Set(files.filter((f) => f.wiki === wiki).map((f) => f.name))]);
}

const credits = {};
const unlicensed = [];
let required = 0;
for (const { src, wiki, name } of files.sort((a, b) => a.src.localeCompare(b.src))) {
  const found = byWiki[wiki].get(name);
  const { title } = found;
  const meta = { ...found.meta, ...LICENCE_OVERRIDES[title] };
  const licence = meta.LicenseShortName?.value;
  if (!licence) {
    unlicensed.push(title);
    continue;
  }
  credits[src] = {
    page: `https://${wiki === "en" ? "en.wikipedia" : "commons.wikimedia"}.org/wiki/File:${encodeURIComponent(title.replace(/^File:/, "").replace(/ /g, "_"))}`,
    // The author's own wording of the credit, where the file asks for one, wins over the Artist field.
    author: text(meta.Attribution?.value) || text(meta.Artist?.value) || undefined,
    licence,
    licenceUrl: meta.LicenseUrl?.value,
  };
  if (meta.AttributionRequired?.value === "true") required++;
}
// A file without a licence template has no credit to show: swap the picture rather than show it uncredited.
if (unlicensed.length) throw new Error(`no licence on Wikimedia:\n${unlicensed.join("\n")}`);
writeFileSync(OUT, JSON.stringify(credits, null, 1) + "\n");
console.log(`${files.length} pictures, ${required} need attribution → ${OUT}`);
