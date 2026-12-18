import { useEffect, useState } from 'react';
import { X } from 'lucide-react';

export interface SnackbarState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
  /** Auto-dismiss delay. Paused while the pointer or keyboard focus is inside. */
  durationMs: number;
}

interface SnackbarProps {
  snackbar: SnackbarState | null;
  onDismiss: () => void;
}

/**
 * The polite live region stays mounted so screen readers announce each new message.
 * Nothing here moves focus; Undo is a regular button in the tab order.
 */
export function Snackbar({ snackbar, onDismiss }: SnackbarProps) {
  const [paused, setPaused] = useState(false);
  const id = snackbar?.id;
  const durationMs = snackbar?.durationMs;

  useEffect(() => {
    if (id === undefined || durationMs === undefined || paused) return;
    const timer = window.setTimeout(onDismiss, durationMs);
    return () => window.clearTimeout(timer);
  }, [id, durationMs, paused, onDismiss]);

  return (
    <div
      role="status"
      aria-live="polite"
      aria-atomic="true"
      data-testid="strato-snackbar"
      style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
      className="fixed left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-40 sm:min-w-[300px] sm:max-w-md pointer-events-none"
    >
      {snackbar && (
        <div
          onMouseEnter={() => setPaused(true)}
          onMouseLeave={() => setPaused(false)}
          onFocus={() => setPaused(true)}
          onBlur={() => setPaused(false)}
          className="pointer-events-auto rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)] border border-[var(--border-subtle)] pl-4 pr-2 py-2 shadow-[var(--shadow-elevated)] flex items-center gap-3"
        >
          <span className="text-sm font-medium flex-1">{snackbar.message}</span>

          {snackbar.actionLabel && snackbar.onAction && (
            <button
              type="button"
              onClick={() => {
                snackbar.onAction?.();
                onDismiss();
              }}
              className="min-h-[36px] px-2.5 rounded-md text-sm font-semibold underline underline-offset-2 hover:opacity-80 whitespace-nowrap"
            >
              {snackbar.actionLabel}
            </button>
          )}

          <button
            type="button"
            onClick={onDismiss}
            aria-label="Dismiss notification"
            className="w-9 h-9 rounded-lg flex items-center justify-center hover:opacity-75 shrink-0"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>
      )}
    </div>
  );
}
