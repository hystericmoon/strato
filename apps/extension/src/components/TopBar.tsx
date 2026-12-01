import { Download } from 'lucide-react';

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
  return (
    <header
      className="sticky top-0 z-30 border-b"
      style={{
        backgroundColor: 'var(--md-sys-color-surface)',
        borderColor: 'var(--md-sys-color-outline-variant)',
      }}
    >
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-8 px-6">
        {/* Zone 1: Single-element Brand wordmark */}
        <button
          type="button"
          onClick={() => onSelectTab('popup')}
          className="shrink-0 whitespace-nowrap text-lg font-bold tracking-tight focus-visible:outline-2 focus-visible:outline-offset-4"
          style={{
            fontFamily: 'var(--font-display)',
            color: 'var(--md-sys-color-on-surface)',
          }}
        >
          Hub Sync
        </button>

        {/* Zone 2: Concise single-line navigation links */}
        <nav
          aria-label="Primary sections"
          className="flex items-center gap-6 overflow-x-auto"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => onSelectTab(item.id)}
                aria-current={isActive ? 'page' : undefined}
                className="relative shrink-0 whitespace-nowrap py-2 text-sm font-medium transition-colors focus-visible:outline-2 focus-visible:outline-offset-4"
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

        {/* Zone 3: Single primary CTA */}
        <div className="shrink-0">
          <button
            type="button"
            onClick={onDownloadZip}
            disabled={downloadingZip}
            className="m3-btn-filled inline-flex h-10 shrink-0 items-center gap-2 whitespace-nowrap px-4 text-sm font-semibold focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-60"
          >
            <Download className="h-4 w-4" aria-hidden="true" />
            <span>{downloadingZip ? 'Packing...' : 'Download ZIP'}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
