import type { ReactNode } from 'react';
import { Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/ui';
import { StratoMark } from './StratoMark';

export const authInputClass =
  'w-full h-11 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] aria-[invalid=true]:border-[var(--danger-fg)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition';

export const authPrimaryButtonClass =
  'w-full min-h-[44px] rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium inline-flex items-center justify-center active:scale-[0.99] disabled:opacity-55 aria-disabled:opacity-55 ui-transition';

export const authSecondaryButtonClass =
  'w-full min-h-[44px] rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] text-sm font-medium inline-flex items-center justify-center disabled:opacity-55 aria-disabled:opacity-55 ui-transition';

export const authLinkButtonClass =
  'rounded text-sm font-medium text-[var(--accent)] hover:underline underline-offset-2 whitespace-nowrap';

export function AuthError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <div
      id={id}
      role="alert"
      className="rounded-lg px-3.5 py-2.5 bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm"
    >
      {children}
    </div>
  );
}

export function AuthCard({ children }: { children: ReactNode }) {
  return (
    <div className="rounded-2xl bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6 border border-[var(--border-subtle)] shadow-[var(--shadow-card)]">
      {children}
    </div>
  );
}

interface AuthShellProps {
  theme: ThemeMode;
  onToggleTheme: () => void;
  skipLabel: string;
  /** `split` sets an introduction beside the card; `centered` shows the card alone. */
  layout: 'split' | 'centered';
  children: ReactNode;
}

/** The page around every signed-out and account screen. */
export function AuthShell({ theme, onToggleTheme, skipLabel, layout, children }: AuthShellProps) {
  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <a
        href="#auth-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-[var(--cta-bg)] focus:text-[var(--cta-fg)] text-sm font-medium"
      >
        {skipLabel}
      </a>

      <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/90 backdrop-blur-md border-b border-[var(--border-subtle)]">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="w-8 h-8 rounded-lg bg-[var(--brand-tile)] text-[var(--brand-mark)] flex items-center justify-center shrink-0">
              <StratoMark className="w-[18px] h-[18px]" />
            </span>
            <span className="font-display text-[1.0625rem] font-semibold tracking-tight text-[var(--text-primary)]">
              Strato
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] active:scale-[0.98] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-2 ui-transition whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Light theme</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Dark theme</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main
        id="auth-main"
        tabIndex={-1}
        className={
          layout === 'split'
            ? 'flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center'
            : 'flex-1 w-full max-w-md mx-auto px-4 sm:px-6 py-8 sm:py-12 flex flex-col justify-center'
        }
      >
        {children}
      </main>
    </div>
  );
}
