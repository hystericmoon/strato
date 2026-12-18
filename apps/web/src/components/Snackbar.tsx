import { X } from 'lucide-react';

export interface SnackbarState {
  id: number;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface SnackbarProps {
  snackbar: SnackbarState | null;
  onDismiss: () => void;
}

export function Snackbar({ snackbar, onDismiss }: SnackbarProps) {
  if (!snackbar) return null;

  return (
    <div
      role="status"
      aria-live="polite"
      data-testid="strato-snackbar"
      style={{ bottom: 'calc(1.25rem + env(safe-area-inset-bottom, 0px))' }}
      className="fixed left-4 right-4 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-40 sm:min-w-[300px] sm:max-w-md rounded-xl bg-[var(--cta-bg)] text-[var(--cta-fg)] border border-[var(--border-subtle)] pl-4 pr-2 py-2 shadow-[var(--shadow-elevated)] flex items-center gap-3"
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
  );
}
