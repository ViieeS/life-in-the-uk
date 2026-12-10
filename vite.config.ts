import { execFileSync } from "node:child_process";
import { defineConfig } from "vite";
import preact from "@preact/preset-vite";
import { VitePWA } from "vite-plugin-pwa";

// The commit Cloudflare Pages builds, the same value the app shows (src/lib/version.ts).
const VERSION = process.env.CF_PAGES_COMMIT_SHA ?? "dev";

// Its date, for the version label: Cloudflare Pages gives the sha but no date. Vite reads VITE_* from process.env after
// this file runs. Without git history the label shows the sha alone rather than failing the deploy.
try {
  process.env.VITE_COMMIT_DATE = execFileSync("git", ["log", "-1", "--format=%cI"], { encoding: "utf8" }).trim();
} catch {
  console.warn("version-json: no git history, the version label will have no date");
}

export default defineConfig({
  // Exposes Cloudflare Pages' build variables, so the Guide can show which commit a phone runs.
  envPrefix: ["VITE_", "CF_PAGES_"],
  plugins: [
    preact(),
    // version.json: the build the server has now. The app reads it uncached to tell a real update from a service
    // worker that only lags behind a page already loaded from the network. Not precached (json isn't in globPatterns).
    {
      name: "version-json",
      generateBundle() {
        this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ version: VERSION }) });
      },
    },
    VitePWA({
      // Waits for src/lib/appUpdate.ts to say when reloading is safe.
      registerType: "prompt",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      workbox: {
        // A named precache: changing the name made phones refetch every file once, after an update during a deploy
        // had cached index.html in place of the stylesheet. The old cache is deleted on activation.
        cacheId: "lifeuk",
        // 404.html is only for Cloudflare Pages (see public/404.html); the app itself never shows it.
        // Webp for the rank sprites on Progress and wav for the lesson sounds, so both work offline.
        globPatterns: ["**/*.{js,css,html,webp,wav}"],
        globIgnores: ["**/node_modules/**/*", "404.html"],
        // Hint language packs (src/lib/hintPacks.ts) download only when a learner turns a language on, then work
        // offline. Network first, so a deploy that changes a pack reaches the next start rather than the one after.
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.startsWith("/hints/"),
            handler: "NetworkFirst",
            options: { cacheName: "lifeuk-hints", networkTimeoutSeconds: 4 },
          },
        ],
      },
      manifest: {
        name: "Life in the UK",
        short_name: "LifeUK",
        description: "Spaced-repetition trainer for the Life in the UK test",
        theme_color: "#1d3557",
        background_color: "#ffffff",
        display: "standalone",
        icons: [
          { src: "icon.svg", sizes: "any", type: "image/svg+xml" },
          { src: "icon-512.png", sizes: "512x512", type: "image/png" },
        ],
      },
    }),
  ],
});
