/** What to do once a new service worker is waiting. */
export type UpdateAction =
  // The page already runs the newest build (it was loaded from the network); only the worker lags: switch it quietly.
  | "switch-quietly"
  // Reload into the new build now: the learner just came back and has nothing open to lose.
  | "reload"
  // Offer the button and let the learner choose the moment.
  | "offer";

/**
 * `latest` is the build the server has now (null when it couldn't be fetched, e.g. offline); `running` is the build on
 * screen. `resumed` means the app was opened or brought back a moment ago, `busy` that a lesson, test or round is open.
 */
export function updateAction({ latest, running, resumed, busy }: { latest: string | null; running: string; resumed: boolean; busy: boolean }): UpdateAction {
  if (latest !== null && latest === running) return "switch-quietly";
  return resumed && !busy ? "reload" : "offer";
}
