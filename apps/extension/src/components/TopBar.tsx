import { useEffect, useState } from 'react';
import { Download, Menu, X } from 'lucide-react';

export type WorkspaceTab = 'popup' | 'options' | 'sync-lab' | 'files';

interface TopBarProps {
  activeTab: WorkspaceTab;
  onSelectTab: (tab: WorkspaceTab) => void;
  onDownloadZip: () => void;
  downloadingZip: boolean;
}

const NAV_ITEMS: Array<{ id: WorkspaceTab; label: string }> = [
  { id: 'popup', label: 'Popup' },
  { id: 'options', label: 'Options' },
  { id: 'sync-lab', label: 'Media & Sync' },
  { id: 'files', label: 'Extension Files' },
];

export function TopBar({
  activeTab,
  onSelectTab,
  onDownloadZip,
  downloadingZip,
}: TopBarProps) {
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  useEffect(() => {
    if (!mobileMenuOpen) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        setMobileMenuOpen(false);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [mobileMenuOpen]);

  function handleNavClick(tab: WorkspaceTab) {
    onSelectTab(tab);
    setMobileMenuOpen(false);
  }

  return (
    <header
      className="sticky top-0 z-30 border-b backdrop-blur-md"
      style={{
        backgroundColor: 'color-mix(in srgb, var(--bg-canvas) 86%, transparent)',
        borderColor: 'var(--border-subtle)',
      }}
    >
      <div className="mx-auto flex h-14 max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => handleNavClick('popup')}
          className="inline-flex min-h-11 shrink-0 items-center gap-2.5 whitespace-nowrap text-[15px] font-semibold tracking-tight sm:min-h-0"
          style={{
            fontFamily: 'var(--font-display)',
            color: 'var(--text-primary)',
          }}
        >
          <svg
            width="20"
            height="20"
            viewBox="0 0 24 24"
            fill="none"
            aria-hidden="true"
            className="shrink-0"
          >
            <circle
              cx="12"
              cy="12"
              r="7.5"
              stroke="currentColor"
              strokeWidth="1.8"
            />
            <ellipse
              cx="12"
              cy="12"
              rx="10.2"
              ry="3.8"
              stroke="var(--accent)"
              strokeWidth="1.6"
              transform="rotate(-24 12 12)"
            />
          </svg>
          <span>Strato Sphere</span>
        </button>

        <nav
          aria-label="Primary sections"
          className="hidden items-center gap-7 md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className="relative shrink-0 whitespace-nowrap py-4 text-[13.5px] font-medium transition-colors hover:text-[var(--text-primary)]"
                style={{
                  color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                }}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-[2px]"
                    style={{ backgroundColor: 'var(--text-primary)' }}
                  />
                )}
              </button>
            );
          })}
        </nav>

        <div className="flex shrink-0 items-center gap-2">
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={downloadingZip}
            className="ds-btn-primary inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-3.5 text-xs font-semibold disabled:opacity-60 sm:h-8 sm:min-h-0"
          >
            <Download className="h-3.5 w-3.5" aria-hidden="true" />
            <span>{downloadingZip ? 'Packing...' : 'Download ZIP'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="ds-btn-ghost inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-semibold md:hidden"
          >
            {mobileMenuOpen ? (
              <X className="h-4 w-4" aria-hidden="true" />
            ) : (
              <Menu className="h-4 w-4" aria-hidden="true" />
            )}
            <span>Menu</span>
          </button>
        </div>
      </div>

      {mobileMenuOpen && (
        <nav
          id="mobile-nav-menu"
          aria-label="Mobile sections"
          className="border-t px-4 py-3 md:hidden"
          style={{
            backgroundColor: 'var(--bg-surface)',
            borderColor: 'var(--border-subtle)',
          }}
        >
          <div className="flex flex-col gap-1">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => handleNavClick(item.id)}
                  aria-current={isActive ? 'page' : undefined}
                  className="flex min-h-11 w-full items-center justify-between rounded-lg px-3.5 text-left text-sm font-medium transition-colors"
                  style={{
                    backgroundColor: isActive ? 'var(--bg-surface-elevated)' : 'transparent',
                    color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                  }}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span
                      className="font-mono text-[11px]"
                      style={{ color: 'var(--accent-text)' }}
                    >
                      Current
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </nav>
      )}
    </header>
  );
}
