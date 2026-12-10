/** Commit this copy of the app was built from: shown in the Guide and stored with every hint rating. */
export const APP_VERSION = import.meta.env.CF_PAGES_COMMIT_SHA ?? "dev";

/** When that commit was made (ISO 8601), read from git at build time; undefined where git had no history. */
const COMMIT_DATE = import.meta.env.VITE_COMMIT_DATE;

/** "1a2b3c4 · 5 Dec 2026, 14:02", in the device's time zone: several deploys can land on one day. */
export function versionLabel(sha: string = APP_VERSION, committed: string | undefined = COMMIT_DATE): string {
  const short = sha.slice(0, 7);
  if (!committed) return short;
  const when = new Date(committed).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
  return `${short} · ${when}`;
}

/** The version the app ran last time, so a start on a new one can say so (the update itself may reload silently). */
const SEEN_KEY = "lifeuk:seen-version";

/** True once per new version: the first start after an update. A first install or a local build says nothing. */
export function startedOnNewVersion(running: string = APP_VERSION): boolean {
  try {
    const seen = localStorage.getItem(SEEN_KEY);
    localStorage.setItem(SEEN_KEY, running);
    return seen !== null && seen !== running && running !== "dev";
  } catch {
    return false;
  }
}
