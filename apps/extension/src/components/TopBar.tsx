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
      className="sticky top-0 z-30 border-b"
      style={{
        backgroundColor: 'var(--md-sys-color-surface)',
        borderColor: 'var(--md-sys-color-outline-variant)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4 sm:px-6">
        <button
          type="button"
          onClick={() => handleNavClick('popup')}
          className="inline-flex min-h-11 shrink-0 items-center whitespace-nowrap text-lg font-bold tracking-tight sm:min-h-0"
          style={{
            fontFamily: 'var(--font-display)',
            color: 'var(--md-sys-color-on-surface)',
          }}
        >
          Strato Sphere
        </button>

        <nav
          aria-label="Primary sections"
          className="hidden items-center gap-6 md:flex"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => handleNavClick(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className="relative shrink-0 whitespace-nowrap py-2 text-sm font-medium transition-colors"
                style={{
                  color: isActive
                    ? 'var(--md-sys-color-primary)'
                    : 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                {item.label}
                {isActive && (
                  <span
                    aria-hidden="true"
                    className="absolute inset-x-0 bottom-0 h-0.5 rounded-full"
                    style={{ backgroundColor: 'var(--md-sys-color-primary)' }}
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
            className="m3-btn-filled inline-flex min-h-11 shrink-0 items-center gap-2 whitespace-nowrap px-4 text-sm font-semibold disabled:opacity-60 sm:h-10 sm:min-h-0"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{downloadingZip ? 'Packing...' : 'Download ZIP'}</span>
          </button>

          <button
            type="button"
            onClick={() => setMobileMenuOpen((prev) => !prev)}
            aria-expanded={mobileMenuOpen}
            aria-controls="mobile-nav-menu"
            aria-label={mobileMenuOpen ? 'Close navigation menu' : 'Open navigation menu'}
            className="m3-btn-outlined inline-flex min-h-11 items-center gap-1.5 px-3 text-sm font-semibold md:hidden"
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
            backgroundColor: 'var(--md-sys-color-surface-container-low)',
            borderColor: 'var(--md-sys-color-outline-variant)',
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
                  className="flex min-h-11 w-full items-center justify-between rounded-2xl px-4 text-left text-sm font-semibold transition-colors"
                  style={{
                    backgroundColor: isActive
                      ? 'var(--md-sys-color-secondary-container)'
                      : 'transparent',
                    color: isActive
                      ? 'var(--md-sys-color-on-secondary-container)'
                      : 'var(--md-sys-color-on-surface)',
                  }}
                >
                  <span>{item.label}</span>
                  {isActive && (
                    <span className="text-xs font-medium">Current</span>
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
