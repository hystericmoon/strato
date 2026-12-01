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
      data-testid="m3-snackbar"
      style={{ bottom: 'calc(5.5rem + env(safe-area-inset-bottom, 0px))' }}
      className="fixed left-4 right-4 sm:!bottom-6 sm:left-1/2 sm:right-auto sm:-translate-x-1/2 z-40 sm:min-w-[300px] sm:max-w-md rounded-[8px] bg-[var(--md-sys-color-inverse-surface)] text-[var(--md-sys-color-inverse-on-surface)] pl-4 pr-2 py-2 shadow-[var(--md-sys-elevation-3)] flex items-center gap-3"
    >
      <span className="m3-body-medium flex-1">{snackbar.message}</span>

      {snackbar.actionLabel && snackbar.onAction && (
        <button
          type="button"
          onClick={() => {
            snackbar.onAction?.();
            onDismiss();
          }}
          className="min-h-[36px] px-3 rounded-[6px] text-[var(--md-sys-color-inverse-primary)] m3-label-large hover:bg-white/10 whitespace-nowrap"
        >
          {snackbar.actionLabel}
        </button>
      )}

      <button
        type="button"
        onClick={onDismiss}
        aria-label="Dismiss notification"
        className="w-10 h-10 rounded-full flex items-center justify-center hover:bg-white/10 shrink-0"
      >
        <X className="w-4 h-4" aria-hidden="true" />
      </button>
    </div>
  );
}
