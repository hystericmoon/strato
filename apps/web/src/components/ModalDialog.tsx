import { useLayoutEffect, useRef, type ClipboardEventHandler, type ReactNode } from 'react';

interface ModalDialogProps {
  onClose: () => void;
  /** id of the element that titles the dialog */
  labelledBy?: string;
  /** Fallback accessible name when there is no visible title */
  label?: string;
  className?: string;
  onPaste?: ClipboardEventHandler<HTMLDialogElement>;
  children: ReactNode;
}

/**
 * Native modal <dialog>. The browser provides the focus trap, inert background,
 * Escape handling and top-layer stacking; this wrapper adds:
 *  - mounting == open (callers render it conditionally)
 *  - initial focus on `[data-autofocus]` when present, otherwise the first control
 *  - focus return to the opener on unmount (the dialog is removed, not closed natively)
 *  - backdrop click to close (the dialog element has no padding; callers pad an inner wrapper)
 */
export function ModalDialog({
  onClose,
  labelledBy,
  label,
  className = '',
  onPaste,
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onCancel = (e: Event) => {
      // Keep React in charge of unmounting.
      e.preventDefault();
      onCloseRef.current();
    };
    // Chrome skips a cancellable `cancel` on a repeated Escape; `close` still fires.
    const onNativeClose = () => onCloseRef.current();
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('close', onNativeClose);

    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();

    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('close', onNativeClose);
      if (dialog.open) dialog.close();
      if (opener && opener.isConnected) {
        opener.focus();
      } else {
        // The opener was removed (for example the item it opened was deleted).
        document.getElementById('main-content')?.focus();
      }
    };
  }, []);

  return (
    <dialog
      ref={ref}
      aria-labelledby={labelledBy}
      aria-label={labelledBy ? undefined : label}
      onPaste={onPaste}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
      className={`p-0 text-[var(--text-primary)] backdrop:bg-[var(--scrim)] ${className}`}
    >
      {children}
    </dialog>
  );
}
