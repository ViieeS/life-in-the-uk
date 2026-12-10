import type { ComponentChildren } from "preact";
import { useId, useState } from "preact/hooks";
import { splitTerms, type Term } from "../lib/glossary";
import { Icon } from "./Icon";
import { Modal } from "./Modal";

/** Text with each glossary term's first appearance as a tap target that opens its definition. */
export function withTerms(text: string, seen?: Set<Term>): ComponentChildren[] {
  return splitTerms(text, seen).map((run) => (typeof run === "string" ? run : <TermTip text={run.text} term={run.term} />));
}

function TermTip({ text, term }: { text: string; term: Term }) {
  const [open, setOpen] = useState(false);
  const title = useId();
  return (
    <>
      <button class="term" aria-haspopup="dialog" onClick={() => setOpen(true)}>
        {text}
      </button>
      {open && (
        <Modal class="confirm term-tip" label={title} onClose={() => setOpen(false)}>
          {(close) => (
            <>
              <h2 id={title}>{term.term}</h2>
              <p>{term.definition}</p>
              <p class="ref" title="Section of the official handbook">
                <Icon name="guide" />
                <span class="visually-hidden">Official handbook, section </span>
                {term.ref}
              </p>
              <button class="primary" onClick={close}>
                Got it
              </button>
            </>
          )}
        </Modal>
      )}
    </>
  );
}
