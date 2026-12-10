import { useState } from "preact/hooks";
import type { StudyCard } from "../types";
import { Modal } from "./Modal";
import { NoteForm } from "./NoteForm";

const SENDING = "Sending…";
const SENT = "✓ Sent to the author";
const FAILED = "Not sent — no connection? Tap the flag to try again";

/**
 * The flag in the card's corner: an optional note, sent to /api/flag. Render it inside `.card`, which places it.
 * The note opens over the page, not in the card: in the card its Send sat next to the lesson's own Continue, often
 * scrolled out of sight while Continue wasn't. The result shows at the bottom of the card. Key it per card, so the
 * state resets.
 */
export function FlagCard({ card }: { card: StudyCard }) {
  const [report, setReport] = useState("");
  const [noteOpen, setNoteOpen] = useState(false);
  // Kept until the flag is sent, so a failed one can be retried without retyping.
  const [draft, setDraft] = useState("");

  const send = async (note: string) => {
    setDraft(note);
    setNoteOpen(false);
    setReport(SENDING);
    const res = await fetch("/api/flag", { method: "POST", body: JSON.stringify({ id: card.id, note }) }).catch(() => null);
    setReport(res?.ok ? SENT : FAILED);
  };

  return (
    <>
      <button
        class={report === FAILED ? "flag failed" : "flag"}
        aria-pressed={noteOpen || report === SENT}
        aria-label={report === SENT ? "Flagged as wrong" : "Flag this card as wrong"}
        title="Flag as wrong"
        disabled={report === SENDING || report === SENT}
        onClick={() => setNoteOpen((o) => !o)}
      >
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" aria-hidden="true">
          <path d="M5 21V3.5" stroke-linecap="round" />
          <path class="cloth" d="M5 4h12l-2.5 4.5L17 13H5z" />
        </svg>
      </button>
      {noteOpen && (
        <Modal class="flag-sheet" label="flag-sheet-title" onClose={() => setNoteOpen(false)}>
          {(close) => (
            <>
              <h2 id="flag-sheet-title">Flag this card</h2>
              <p class="meta">{card.front}</p>
              <NoteForm
                placeholder="What's wrong with it? (optional, public)"
                initial={draft}
                sendLabel="Send flag"
                onSend={(note) => (close(), send(note))}
                onCancel={close}
              />
            </>
          )}
        </Modal>
      )}
      {!noteOpen && report && <p class="flag-note">{report}</p>}
    </>
  );
}
