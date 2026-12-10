import type { ComponentChildren } from "preact";
import { useEffect, useRef } from "preact/hooks";

/**
 * A modal <dialog>, open while mounted: the page behind goes inert, focus comes back to the control that opened it,
 * and Esc, a tap on the backdrop or `close` (handed to the children) closes it and calls `onClose`, which unmounts it.
 */
export function Modal({
  class: className,
  label,
  onClose,
  children,
}: {
  class: string;
  /** The id of the element that names the dialog. */
  label?: string;
  onClose: () => void;
  children: (close: () => void) => ComponentChildren;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => ref.current?.showModal(), []);
  // onClose is called here too, not only from the close event: that event can come late, or not at all once the view
  // holding the dialog is hidden (an action that switches tab), and the next tap would find it mounted but shut.
  const close = () => {
    ref.current?.close();
    onClose();
  };
  return (
    // A tap on the backdrop lands on the dialog itself: the content fills it edge to edge, padding included.
    <dialog ref={ref} class={`modal ${className}`} aria-labelledby={label} onClose={onClose} onClick={(e) => e.target === ref.current && close()}>
      <div>{children(close)}</div>
    </dialog>
  );
}
