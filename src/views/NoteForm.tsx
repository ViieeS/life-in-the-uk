import { useEffect, useRef, useState } from "preact/hooks";

/** Multi-line text with Cancel / Send — the native prompt() is a single line on iOS. */
export function NoteForm({
  placeholder,
  initial = "",
  required = false,
  sendLabel = "Send",
  onSend,
  onCancel,
}: {
  placeholder: string;
  /** Text to start from, e.g. a draft whose send failed. */
  initial?: string;
  /** Send stays disabled until something is typed. */
  required?: boolean;
  sendLabel?: string;
  onSend: (text: string) => void;
  onCancel: () => void;
}) {
  const [text, setText] = useState(initial);
  const field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => field.current?.focus(), []);

  return (
    <div class="note-form">
      <textarea rows={3} placeholder={placeholder} value={text} onInput={(e) => setText(e.currentTarget.value)} ref={field} />
      <div class="choices">
        <button onClick={onCancel}>Cancel</button>
        <button class="primary" disabled={required && !text.trim()} onClick={() => onSend(text)}>
          {sendLabel}
        </button>
      </div>
    </div>
  );
}
