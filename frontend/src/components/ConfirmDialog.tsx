import { useEffect, useId, useRef } from 'react';
import { Button } from './Button';

interface ConfirmDialogProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  onConfirm: () => void;
  onCancel: () => void;
}

/**
 * A modal question. The native dialog keeps focus inside, makes the page behind it
 * inert, closes on Escape and gives focus back to the button that opened it.
 */
export function ConfirmDialog({ title, message, confirmLabel, cancelLabel = 'Cancel', onConfirm, onCancel }: ConfirmDialogProps) {
  const id = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const answered = useRef(false);

  useEffect(() => {
    const element = dialog.current;
    const opener = document.activeElement;
    if (element && !element.open) element.showModal();
    return () => {
      element?.close();
      if (opener instanceof HTMLElement && opener.isConnected) opener.focus();
    };
  }, []);

  /** A double click can land twice before React re-renders: act on the first only. */
  function answer(action: () => void) {
    if (answered.current) return;
    answered.current = true;
    action();
  }

  return (
    <dialog
      ref={dialog}
      className="confirm-dialog"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-message`}
      onCancel={(event) => {
        event.preventDefault();
        answer(onCancel);
      }}
      onClose={() => {
        // The browser may close it directly (a repeated Escape). Ignore our own close().
        if (dialog.current && !dialog.current.open) answer(onCancel);
      }}
    >
      <h2 id={`${id}-title`}>{title}</h2>
      <p id={`${id}-message`}>{message}</p>
      <div className="confirm-dialog__actions">
        <Button variant="ghost" onClick={() => answer(onCancel)}>
          {cancelLabel}
        </Button>
        <Button onClick={() => answer(onConfirm)}>{confirmLabel}</Button>
      </div>
    </dialog>
  );
}
