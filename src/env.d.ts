interface ImportMetaEnv {
  /** Commit Cloudflare Pages built; undefined in local builds. */
  readonly CF_PAGES_COMMIT_SHA?: string;
  /** That commit's date, ISO 8601, set in vite.config.ts from git. */
  readonly VITE_COMMIT_DATE?: string;
}
