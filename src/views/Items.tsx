import { useState } from "preact/hooks";
import lute from "../assets/items/lute.webp";
import luteWorn from "../assets/items/lute-worn.webp";
import scroll from "../assets/items/scroll.webp";
import scrollWorn from "../assets/items/scroll-worn.webp";
import shield from "../assets/items/shield.webp";
import shieldWorn from "../assets/items/shield-worn.webp";
import sword from "../assets/items/sword.webp";
import swordWorn from "../assets/items/sword-worn.webp";
import { ITEMS, itemStatus, POLISH_SIZE, type Item, type ItemState } from "../lib/items";
import type { SavedState } from "../lib/storage";
import type { StudyCard, Unit } from "../types";
import { Modal } from "./Modal";

const IMAGES: Record<Item["id"], { shining: string; worn: string }> = {
  shield: { shining: shield, worn: shieldWorn },
  sword: { shining: sword, worn: swordWorn },
  lute: { shining: lute, worn: luteWorn },
  scroll: { shining: scroll, worn: scrollWorn },
};

/** The item's picture for its state; a missing one is the shining picture, drawn as a silhouette by CSS. */
export const itemImage = (item: Item, state: ItemState) => IMAGES[item.id][state === "worn" ? "worn" : "shining"];

export type ItemSnapshot = ReturnType<typeof itemStatus>[];

/** Every item's status now, in ITEMS order: taken when a round starts, to show at its end what the round did. */
export const itemSnapshot = (units: Unit[], deck: StudyCard[], state: SavedState): ItemSnapshot =>
  ITEMS.map((item) => itemStatus(item, units, deck, state, new Date()));

/**
 * What a round did to the items: a worn one polished back to shining, or one still worn with fewer due cards. Nothing
 * when the round touched none, so a round without effect doesn't claim one.
 */
export function ItemChanges({ before, units, deck, state }: { before: ItemSnapshot; units: Unit[]; deck: StudyCard[]; state: SavedState }) {
  const now = new Date();
  const changes = ITEMS.flatMap((item, i) => {
    const was = before[i];
    const is = itemStatus(item, units, deck, state, now);
    if (was.state === "worn" && is.state === "shining") return [{ item, is, text: `${item.title} polished: shining again` }];
    if (was.state === "worn" && is.due < was.due) return [{ item, is, text: `${item.title}: ${was.due} → ${is.due} cards due` }];
    return [];
  });
  if (changes.length === 0) return null;
  return (
    <ul class="item-changes">
      {changes.map(({ item, is, text }) => (
        <li class={is.state}>
          <img src={itemImage(item, is.state)} width={128} height={128} alt="" />
          <span>{text}</span>
        </li>
      ))}
    </ul>
  );
}

/**
 * The four items under the rank: a silhouette until found, then shining or worn. A tap opens the item: its picture up
 * close, what it covers and how it stands, with the one thing to do about it (polish a worn one, find a missing one).
 */
export function Items({
  units,
  deck,
  state,
  onPolish,
  onFind,
}: {
  units: Unit[];
  deck: StudyCard[];
  state: SavedState;
  onPolish: (item: Item) => void;
  onFind: (item: Item) => void;
}) {
  const now = new Date();
  const [open, setOpen] = useState<Item | null>(null);
  return (
    <>
      <div class="items">
        {ITEMS.map((item) => {
          const { state: s, left, due } = itemStatus(item, units, deck, state, now);
          return (
            <button class={`item ${s}`} aria-haspopup="dialog" onClick={() => setOpen(item)}>
              <img src={itemImage(item, s)} width={128} height={128} alt="" />
              <span>{item.title}</span>
              <small>{s === "missing" ? `★ ${left} to go` : s === "worn" ? `Polish · ${due}` : "Shining"}</small>
            </button>
          );
        })}
      </div>
      {open && (
        <ItemDetail
          item={open}
          status={itemStatus(open, units, deck, state, now)}
          onPolish={() => onPolish(open)}
          onFind={() => onFind(open)}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function ItemDetail({
  item,
  status,
  onPolish,
  onFind,
  onClose,
}: {
  item: Item;
  status: ReturnType<typeof itemStatus>;
  onPolish: () => void;
  onFind: () => void;
  onClose: () => void;
}) {
  const { state: s, checkpoints, left, cards, due } = status;
  return (
    <Modal class={`item-detail ${s}`} label="item-detail-title" onClose={onClose}>
      {(close) => (
        <>
          <img src={itemImage(item, s)} width={128} height={128} alt="" />
          <p class="eyebrow">{item.part}</p>
          <h2 id="item-detail-title">{item.title}</h2>
          <p>{item.blurb}</p>
          {s === "missing" ? (
            <>
              <p class="meta">
                Not found yet: it's yours once all {checkpoints} checkpoints of {item.part} have their star. {left} to go.
              </p>
              <button class="primary" onClick={() => (close(), onFind())}>
                Show its checkpoints
              </button>
            </>
          ) : s === "worn" ? (
            <>
              <p class="meta state">
                Worn: {due} of its {cards} cards are due.
                {due > POLISH_SIZE && ` A polish takes ${POLISH_SIZE} at a time.`}
              </p>
              <button class="primary" onClick={() => (close(), onPolish())}>
                Polish · {Math.min(due, POLISH_SIZE)} cards
              </button>
            </>
          ) : (
            <p class="meta state">
              Shining. It wears once a tenth of its {cards} cards slip: due again, or forgotten and not yet answered right.
            </p>
          )}
          <button class="link" onClick={close}>
            Close
          </button>
        </>
      )}
    </Modal>
  );
}
