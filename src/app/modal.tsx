import { useEffect, useRef, type ReactNode } from "react";
import { X } from "lucide-react";

export function Modal({ title, children, close }: {title: string; children: ReactNode; close: () => void}) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    element.querySelector<HTMLInputElement>("input:not([type=hidden])")?.focus();
    return () => element.close();
  }, []);
  return <dialog aria-labelledby="modal-heading" ref={ref} onCancel={e => {e.preventDefault(); close();}}>
    <div className="bar"><h2 id="modal-heading">{title}</h2>
      <button type="button" className="icon" aria-label="Close" onClick={close}><X/></button>
    </div>
    {children}
  </dialog>;
}
