import {
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type ClipboardEventHandler,
  type ReactNode,
} from 'react';

interface ModalDialogProps {
  onClose: () => void;
  /** id of the element that titles the dialog */
  labelledBy?: string;
  /** Fallback accessible name when there is no visible title */
  label?: string;
  className?: string;
  onPaste?: ClipboardEventHandler<HTMLDialogElement>;
  /** Unsaved input exists: backdrop click is ignored and Escape asks before closing. */
  dirty?: boolean;
  children: ReactNode;
}

/** Open dialogs, topmost last, so only that one reacts to Escape. */
const openStack: HTMLDialogElement[] = [];

/**
 * Native modal <dialog>. The browser provides the focus trap, inert background,
 * Escape handling and top-layer stacking; this wrapper adds:
 *  - mounting == open (callers render it conditionally)
 *  - initial focus on `[data-autofocus]` when present, otherwise the first control
 *  - focus return to the opener on unmount (the dialog is removed, not closed natively)
 *  - backdrop click to close (the dialog element has no padding; callers pad an inner wrapper)
 *  - while `dirty`, an inline "Discard your changes?" bar instead of closing on Escape.
 *    The caller's own close buttons call `onClose` directly and are not intercepted.
 */
export function ModalDialog({
  onClose,
  labelledBy,
  label,
  className = '',
  onPaste,
  dirty = false,
  children,
}: ModalDialogProps) {
  const ref = useRef<HTMLDialogElement>(null);
  const onCloseRef = useRef(onClose);
  onCloseRef.current = onClose;
  const dirtyRef = useRef(dirty);
  dirtyRef.current = dirty;

  const [confirming, setConfirming] = useState(false);
  if (confirming && !dirty) setConfirming(false);
  const showBar = confirming && dirty;
  const showBarRef = useRef(showBar);
  showBarRef.current = showBar;

  const barRef = useRef<HTMLDivElement>(null);
  const keepRef = useRef<HTMLButtonElement>(null);
  /** Last focused element outside the bar: where "Keep editing" returns to. */
  const fieldRef = useRef<HTMLElement | null>(null);
  const barTitleId = useId();

  function askToDiscard() {
    setConfirming(true);
    // No-op until the bar is rendered; the effect below covers that case.
    keepRef.current?.focus();
  }

  function keepEditing() {
    setConfirming(false);
    const dialog = ref.current;
    const active = document.activeElement;
    // Leave focus alone if the user already moved back to a field.
    const elsewhere =
      active !== dialog && dialog?.contains(active) && !barRef.current?.contains(active);
    if (elsewhere) return;
    const field = fieldRef.current?.isConnected
      ? fieldRef.current
      : dialog?.querySelector<HTMLElement>('[data-autofocus]');
    field?.focus();
  }

  const askRef = useRef(askToDiscard);
  askRef.current = askToDiscard;
  const keepEditingRef = useRef(keepEditing);
  keepEditingRef.current = keepEditing;

  useLayoutEffect(() => {
    if (showBar) keepRef.current?.focus();
  }, [showBar]);

  useLayoutEffect(() => {
    const dialog = ref.current;
    if (!dialog) return;
    const opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;

    const onCancel = (e: Event) => {
      // Keep React in charge of unmounting.
      e.preventDefault();
      if (dirtyRef.current) askRef.current();
      else onCloseRef.current();
    };
    // Chrome skips a cancellable `cancel` on a repeated Escape; `close` still fires.
    const onNativeClose = () => {
      if (dialog.open) return;
      if (!dirtyRef.current) return onCloseRef.current();
      dialog.showModal();
      askRef.current();
    };
    // Cancelling the keydown stops the browser from raising a close request at all, so
    // repeated Escapes cannot force a dirty dialog shut. Listens on window because focus
    // falls to <body> when the focused control is removed.
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || e.isComposing || !dirtyRef.current) return;
      if (openStack[openStack.length - 1] !== dialog) return;
      e.preventDefault();
      if (e.repeat) return;
      if (showBarRef.current) keepEditingRef.current();
      else askRef.current();
    };
    const onFocusIn = (e: FocusEvent) => {
      const target = e.target as HTMLElement;
      if (target !== dialog && !barRef.current?.contains(target)) fieldRef.current = target;
    };
    dialog.addEventListener('cancel', onCancel);
    dialog.addEventListener('close', onNativeClose);
    dialog.addEventListener('focusin', onFocusIn);
    window.addEventListener('keydown', onKeyDown, true);
    openStack.push(dialog);

    if (!dialog.open) dialog.showModal();
    dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus();

    return () => {
      dialog.removeEventListener('cancel', onCancel);
      dialog.removeEventListener('close', onNativeClose);
      dialog.removeEventListener('focusin', onFocusIn);
      window.removeEventListener('keydown', onKeyDown, true);
      openStack.splice(openStack.indexOf(dialog), 1);
      if (dialog.open) dialog.close();
      if (opener && opener.isConnected && opener !== document.body) {
        opener.focus();
      } else {
        // No opener to return to: it was removed (deleted item) or the dialog came from a deep link.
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
        if (e.target === e.currentTarget && !dirty) onClose();
      }}
      className={`p-0 text-[var(--text-primary)] backdrop:bg-[var(--scrim)] ${
        showBar ? 'scroll-pb-28' : ''
      } ${className}`}
    >
      {children}
      {showBar && (
        <div
          ref={barRef}
          role="group"
          aria-labelledby={barTitleId}
          className="sticky bottom-0 z-10 flex flex-wrap items-center justify-between gap-3 px-6 py-3 sm:px-7 bg-[var(--bg-surface)] border-t border-[var(--border-strong)] shadow-[var(--shadow-elevated)]"
        >
          <p id={barTitleId} className="text-sm font-semibold text-[var(--text-primary)]">
            Discard your changes?
          </p>
          <div className="flex items-center gap-2 ml-auto">
            <button
              ref={keepRef}
              type="button"
              onClick={keepEditing}
              className="min-h-[36px] pointer-coarse:min-h-[44px] px-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium hover:bg-[var(--bg-subtle)] ui-transition"
            >
              Keep editing
            </button>
            <button
              type="button"
              onClick={onClose}
              className="min-h-[36px] pointer-coarse:min-h-[44px] px-4 rounded-lg bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm font-medium hover:border-[var(--danger-fg)] ui-transition"
            >
              Discard
            </button>
          </div>
        </div>
      )}
    </dialog>
  );
}
