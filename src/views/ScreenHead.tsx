import type { ComponentChildren } from "preact";

/**
 * A screen's top bar: the way back, and whatever must stay in view with it (a round's score). It sticks while the
 * screen scrolls, so leaving never takes a scroll back to the top.
 */
export function ScreenHead({ back, onBack, children }: { back: string; onBack: () => void; children?: ComponentChildren }) {
  return (
    <div class="screen-head">
      <button class="link back" onClick={onBack}>
        ← {back}
      </button>
      {children}
    </div>
  );
}
