import { registerSW } from "virtual:pwa-register";
import { updateAction } from "./updatePolicy";
import { APP_VERSION } from "./version";

// A home-screen app on iOS is resumed, not reloaded, so the browser's own update check (on navigation) rarely runs
// and a deploy took several manual reloads to show up. Instead: check whenever the app comes back to the foreground,
// download the new version in the background, and apply it right then if nothing is open — otherwise offer a button,
// since reloading on its own could throw away an open answer, a round or a mock test.
const CHECK_EVERY_MS = 15 * 60_000;
// How long after opening or returning to the app a reload still reads as part of the return, not an interruption.
const RESUME_WINDOW_MS = 15_000;
// Screens with work a reload would lose or interrupt: lessons, review, Mistakes and drill rounds, mock tests, the timeline, and
// the results that follow them.
const BUSY = ".lesson, .review, .timeline, .done, .results";

let ready = false;
let accepted = false;
// Set while a waiting worker is switched in under a page that already runs its build: its takeover needs no reload.
let switchingQuietly = false;
let resumedAt = Date.now();
let notify = () => {};

function offer() {
  ready = true;
  notify();
}

/** The build the server has now; the page compares it with its own to tell a real update from a lagging worker. */
async function latestVersion(): Promise<string | null> {
  try {
    const res = await fetch("/version.json", { cache: "no-store" });
    return res.ok ? ((await res.json()) as { version: string }).version : null;
  } catch {
    return null;
  }
}

async function onWaiting() {
  if (accepted) return;
  const action = updateAction({
    latest: await latestVersion(),
    running: APP_VERSION,
    resumed: Date.now() - resumedAt < RESUME_WINDOW_MS,
    busy: document.querySelector(BUSY) !== null,
  });
  if (action === "switch-quietly") {
    switchingQuietly = true;
    void switchToWaiting();
  } else if (action === "reload") void applyUpdate();
  else offer();
}

const switchToWaiting = registerSW({
  onNeedRefresh() {
    void onWaiting();
  },
  // The new version takes over every open instance at once, also when the tap was in another one. Only the
  // instance that was tapped reloads; the others keep their work and keep offering the button.
  onNeedReload() {
    if (accepted) location.reload();
    else if (switchingQuietly) switchingQuietly = false;
    else offer();
  },
  onRegisteredSW(_url, registration) {
    if (!registration) return;
    // Offline the check would only throw; a frozen background app runs neither the timer nor the listener.
    const check = () => navigator.onLine && registration.update();
    document.addEventListener("visibilitychange", () => {
      if (document.visibilityState !== "visible") return;
      resumedAt = Date.now();
      check();
    });
    // An app kept open on screen sees a deploy too. The check fetches only sw.js, under 1 KB compressed.
    setInterval(check, CHECK_EVERY_MS);
  },
});

/** Calls `listener` once a new version is ready to apply by a tap (at once, if it already is). */
export function onUpdateReady(listener: () => void): void {
  notify = listener;
  if (ready) listener();
}

/** Resolves once the worker being installed, if any, is installed (or failed). */
function installFinished(registration: ServiceWorkerRegistration): Promise<void> {
  const worker = registration.installing;
  if (!worker) return Promise.resolve();
  return new Promise((resolve) => {
    const done = () => {
      if (worker.state === "installing") return;
      worker.removeEventListener("statechange", done);
      resolve();
    };
    worker.addEventListener("statechange", done);
  });
}

export async function applyUpdate(): Promise<void> {
  accepted = true;
  const registration = await navigator.serviceWorker.getRegistration();
  if (!registration) return location.reload();
  // Two deploys minutes apart: fetch the newest first, so one reload covers both instead of a second button after it.
  if (navigator.onLine) await registration.update().catch(() => undefined);
  await installFinished(registration);
  // Another instance may have switched to the new version already; then there is nothing left to activate.
  if (!registration.waiting) return location.reload();
  navigator.serviceWorker.addEventListener("controllerchange", () => location.reload(), { once: true });
  void switchToWaiting(true);
}
