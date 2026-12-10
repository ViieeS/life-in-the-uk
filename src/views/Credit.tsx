import { useState } from "preact/hooks";
import { creditOf, creditsDue, fileName, type Credit } from "../lib/pictureCredits";

/** Author, licence and the file page, as one line. */
function CreditText({ credit }: { credit: Credit }) {
  return (
    <>
      {credit.author && <>{credit.author} · </>}
      {credit.licenceUrl ? (
        <a href={credit.licenceUrl} target="_blank" rel="noopener">
          {credit.licence}
        </a>
      ) : (
        credit.licence
      )}
    </>
  );
}

/** The credit under a picture shown full screen: the one place a picture carries its credit itself. */
export function CreditLine({ src }: { src: string }) {
  const credit = creditOf(src);
  if (!credit) return null;
  return (
    <span class="credit">
      <CreditText credit={credit} />
      {" · "}
      <a href={credit.page} target="_blank" rel="noopener">
        {credit.page.startsWith("https://en.wikipedia.org/") ? "Wikipedia" : "Wikimedia Commons"}
      </a>
    </span>
  );
}

/**
 * The app's notices and credits, folded at the foot of the Guide. The picture list is long, so it is built only once
 * the section is opened.
 */
export function Credits() {
  const [open, setOpen] = useState(false);
  return (
    <details class="credits" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>About and credits</summary>
      {open && (
        <div>
          <p>
            Unofficial: not affiliated with or endorsed by the Home Office or the handbook's publisher. The cards restate
            facts from <i>Life in the United Kingdom: A Guide for New Residents</i>, © Crown copyright.
          </p>
          <p>
            Code:{" "}
            <a href="https://github.com/ViieeS/life-in-the-uk" target="_blank" rel="noopener">
              github.com/ViieeS/life-in-the-uk
            </a>
            , MIT licence. Rank, item and scene pictures were made for this app.
          </p>
          <p>Sounds, all CC0: Kenney (kenney.nl), TheAtomicBrain and soneproject (freesound.org), StarNinjas (opengameart.org).</p>
          <p>Card pictures come from Wikimedia Commons. Those whose licence asks for a credit:</p>
          <ul>
            {creditsDue().map((c) => (
              <li>
                <a href={c.page} target="_blank" rel="noopener">
                  {fileName(c)}
                </a>{" "}
                — <CreditText credit={c} />
              </li>
            ))}
          </ul>
        </div>
      )}
    </details>
  );
}
