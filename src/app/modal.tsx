import { useLayoutEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({ title, children, close }: { title: string; children: ReactNode; close: () => void }) {
  const ref = useRef<HTMLDialogElement>(null);
  // Close before React removes the dialog so the browser restores focus.
  useLayoutEffect(() => {
    const element = ref.current!;
    element.showModal();
    element
      .querySelector<HTMLElement>('[role="tab"][aria-selected="true"], input:not([hidden],[type=hidden])')
      ?.focus();
    return () => element.close();
  }, []);
  return (
    <dialog
      aria-labelledby="modal-heading"
      ref={ref}
      onCancel={(e) => {
        e.preventDefault();
        close();
      }}
    >
      <div className="bar">
        <h2 id="modal-heading">{title}</h2>
        <button type="button" className="icon" aria-label="Close" onClick={close}>
          <X />
        </button>
      </div>
      {children}
    </dialog>
  );
}
