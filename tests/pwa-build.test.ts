import { existsSync, mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { build } from "vite";

// Incident 2026-10-04: Cloudflare Pages answered a missing file with index.html (status 200), the service worker
// precached that HTML as the stylesheet during a deploy, and the app ran unstyled until the precache was renamed.
// These tests pin what keeps the precache healthy: real 404s, and a manifest that matches the files deployed.

const root = join(import.meta.dirname, "..");
let out: string;
let indexHtml: string;
let precached: { url: string; revision: string | null }[];

beforeAll(async () => {
  out = mkdtempSync(join(tmpdir(), "lifeuk-build-"));
  // Vitest sets NODE_ENV=test, and the PWA plugin then writes a development sw.js; the deployed one is production.
  const nodeEnv = process.env.NODE_ENV;
  process.env.NODE_ENV = "production";
  try {
    await build({ root, mode: "production", logLevel: "silent", build: { outDir: out, emptyOutDir: true } });
  } finally {
    process.env.NODE_ENV = nodeEnv;
  }
  indexHtml = readFileSync(join(out, "index.html"), "utf8");
  const sw = readFileSync(join(out, "sw.js"), "utf8");
  precached = [...sw.matchAll(/\{url:"([^"]+)",revision:(null|"[^"]*")\}/g)].map(([, url, revision]) => ({
    url,
    revision: revision === "null" ? null : revision.slice(1, -1),
  }));
}, 60_000);

afterAll(() => rmSync(out, { recursive: true, force: true }));

describe("deployed files", () => {
  it("include 404.html, so Cloudflare Pages answers a missing file with 404 instead of index.html", () => {
    expect(existsSync(join(out, "404.html"))).toBe(true);
  });
});

describe("service worker precache", () => {
  it("lists every script and stylesheet index.html loads", () => {
    const assets = [...indexHtml.matchAll(/(?:src|href)="\/(assets\/[^"]+)"/g)].map(([, path]) => path);
    expect(assets.some((a) => a.endsWith(".css"))).toBe(true);
    expect(assets.some((a) => a.endsWith(".js"))).toBe(true);
    for (const asset of assets) expect(precached.map((p) => p.url)).toContain(asset);
  });

  it("lists only files that exist in the build", () => {
    expect(precached.length).toBeGreaterThan(0);
    for (const { url } of precached) expect(existsSync(join(out, url)), url).toBe(true);
  });

  it("lists the rank, item and scene sprites, so they show offline", () => {
    // 6 rank heads, 4 items each shining and worn, 8 answer scenes; less the two swords and the arts, battle and vote
    // scenes: under Vite's 4 KB limit, they ship inlined in the JS.
    expect(precached.filter((p) => p.url.endsWith(".webp"))).toHaveLength(17);
  });

  it("leaves 404.html out: the app never shows it", () => {
    expect(precached.map((p) => p.url)).not.toContain("404.html");
  });

  it("keeps the named precache: back on the default name, a phone not yet updated would keep its poisoned cache", () => {
    expect(readFileSync(join(out, "sw.js"), "utf8")).toContain('setCacheNameDetails({prefix:"lifeuk"})');
  });
});
