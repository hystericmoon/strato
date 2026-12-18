import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Download,
  FileCode2,
  FolderSync,
  LayoutGrid,
  Moon,
  RefreshCw,
  Search,
  Settings,
  Sun,
  X,
} from 'lucide-react';
import { EXTENSION_SOURCE_FILES } from '../lib/extensionBundle';
import type { WorkspaceTab } from './TopBar';

interface CommandItem {
  id: string;
  group: 'Views' | 'Actions' | 'Extension Source';
  label: string;
  detail: string;
  shortcut?: string;
  icon: 'view' | 'settings' | 'sync' | 'files' | 'theme' | 'download' | 'code';
  run: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  isDark: boolean;
  onClose: () => void;
  onSelectTab: (tab: WorkspaceTab) => void;
  onOpenSourceFile: (path: string) => void;
  onToggleTheme: () => void;
  onRunSync: () => void;
  onDownloadZip: () => void;
}

export function CommandPalette({
  open,
  isDark,
  onClose,
  onSelectTab,
  onOpenSourceFile,
  onToggleTheme,
  onRunSync,
  onDownloadZip,
}: CommandPaletteProps) {
  const [query, setQuery] = useState('');
  const [activeIndex, setActiveIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const items = useMemo<CommandItem[]>(() => {
    const core: CommandItem[] = [
      {
        id: 'nav-popup',
        group: 'Views',
        label: 'Action Popup & Live Sync',
        detail: 'Inspect 400px popup, bookmark tree, and storage sync map',
        shortcut: '1',
        icon: 'view',
        run: () => onSelectTab('popup'),
      },
      {
        id: 'nav-options',
        group: 'Views',
        label: 'Extension Options',
        detail: 'Configure sync schedule, root folder, and Supabase RLS session',
        shortcut: '2',
        icon: 'settings',
        run: () => onSelectTab('options'),
      },
      {
        id: 'nav-sync-lab',
        group: 'Views',
        label: 'Media & Supabase Sync',
        detail: 'Compress images to 1600px and edit live collections and links',
        shortcut: '3',
        icon: 'sync',
        run: () => onSelectTab('sync-lab'),
      },
      {
        id: 'nav-files',
        group: 'Views',
        label: 'Extension Files',
        detail: 'Browse Manifest V3 source files and unpacked install steps',
        shortcut: '4',
        icon: 'files',
        run: () => onSelectTab('files'),
      },
      {
        id: 'act-sync',
        group: 'Actions',
        label: 'Run Incremental Sync',
        detail: 'Pull Supabase collections and items into Chrome Bookmarks',
        icon: 'sync',
        run: onRunSync,
      },
      {
        id: 'act-theme',
        group: 'Actions',
        label: isDark ? 'Switch to Light Theme' : 'Switch to Dark Theme',
        detail: 'Update workspace and popup surface polarity',
        icon: 'theme',
        run: onToggleTheme,
      },
      {
        id: 'act-zip',
        group: 'Actions',
        label: 'Download Extension ZIP',
        detail: 'Bundle strato-sphere-mv3-extension.zip with baked env',
        icon: 'download',
        run: onDownloadZip,
      },
    ];

    const files: CommandItem[] = EXTENSION_SOURCE_FILES.map((file) => ({
      id: `file-${file.path}`,
      group: 'Extension Source',
      label: file.path,
      detail: file.role,
      icon: 'code',
      run: () => onOpenSourceFile(file.path),
    }));

    return [...core, ...files];
  }, [isDark, onDownloadZip, onOpenSourceFile, onRunSync, onSelectTab, onToggleTheme]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return items;
    return items.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.detail.toLowerCase().includes(q) ||
        item.group.toLowerCase().includes(q)
    );
  }, [items, query]);

  useEffect(() => {
    if (!open) return;
    setQuery('');
    setActiveIndex(0);
    const frame = requestAnimationFrame(() => {
      inputRef.current?.focus();
    });
    return () => cancelAnimationFrame(frame);
  }, [open]);

  useEffect(() => {
    setActiveIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      } else if (event.key === 'ArrowDown') {
        event.preventDefault();
        setActiveIndex((prev) => (filtered.length > 0 ? (prev + 1) % filtered.length : 0));
      } else if (event.key === 'ArrowUp') {
        event.preventDefault();
        setActiveIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0
        );
      } else if (event.key === 'Enter' && filtered[activeIndex]) {
        event.preventDefault();
        filtered[activeIndex].run();
        onClose();
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [activeIndex, filtered, onClose, open]);

  if (!open) return null;

  const groups: Array<CommandItem['group']> = ['Views', 'Actions', 'Extension Source'];

  function renderIcon(kind: CommandItem['icon']) {
    const cls = 'h-4 w-4 shrink-0';
    switch (kind) {
      case 'view':
        return <LayoutGrid className={cls} aria-hidden="true" />;
      case 'settings':
        return <Settings className={cls} aria-hidden="true" />;
      case 'sync':
        return <RefreshCw className={cls} aria-hidden="true" />;
      case 'files':
        return <FolderSync className={cls} aria-hidden="true" />;
      case 'theme':
        return isDark ? (
          <Sun className={cls} aria-hidden="true" />
        ) : (
          <Moon className={cls} aria-hidden="true" />
        );
      case 'download':
        return <Download className={cls} aria-hidden="true" />;
      case 'code':
        return <FileCode2 className={cls} aria-hidden="true" />;
    }
  }

  let runningFlatIndex = -1;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Command palette"
      className="fixed inset-0 z-50 flex items-start justify-center px-4 pt-[12vh]"
      style={{ backgroundColor: 'rgba(9, 9, 11, 0.64)' }}
      onClick={onClose}
    >
      <div
        className="w-full max-w-xl overflow-hidden rounded-xl border"
        style={{
          backgroundColor: 'var(--bg-surface)',
          borderColor: 'var(--border-strong)',
          boxShadow: 'var(--shadow-modal)',
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div
          className="flex items-center gap-3 border-b px-4 py-3"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <Search
            className="h-4 w-4 shrink-0"
            style={{ color: 'var(--text-muted)' }}
            aria-hidden="true"
          />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Jump to view, action, or extension file..."
            aria-label="Search commands and source files"
            className="w-full bg-transparent text-sm focus:outline-none"
            style={{ color: 'var(--text-primary)' }}
          />
          <button
            type="button"
            onClick={onClose}
            aria-label="Close command palette"
            className="inline-flex h-8 w-8 shrink-0 items-center justify-center rounded-md transition-colors hover:bg-[var(--bg-surface-elevated)]"
            style={{ color: 'var(--text-secondary)' }}
          >
            <X className="h-4 w-4" aria-hidden="true" />
          </button>
        </div>

        <div className="max-h-[360px] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div
              className="px-4 py-10 text-center text-sm"
              style={{ color: 'var(--text-secondary)' }}
            >
              No matching views, actions, or files for &ldquo;{query}&rdquo;.
            </div>
          ) : (
            groups.map((groupName) => {
              const groupItems = filtered.filter((item) => item.group === groupName);
              if (groupItems.length === 0) return null;
              return (
                <div key={groupName} className="mb-2 last:mb-0">
                  <div
                    className="px-3 py-1.5 text-[11px] font-medium"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {groupName}
                  </div>
                  <ul role="listbox" aria-label={groupName} className="space-y-0.5">
                    {groupItems.map((item) => {
                      runningFlatIndex += 1;
                      const currentIdx = runningFlatIndex;
                      const isActive = currentIdx === activeIndex;
                      return (
                        <li key={item.id} role="option" aria-selected={isActive}>
                          <button
                            type="button"
                            onMouseEnter={() => setActiveIndex(currentIdx)}
                            onClick={() => {
                              item.run();
                              onClose();
                            }}
                            className="flex min-h-11 w-full items-center justify-between gap-3 rounded-lg px-3 py-2 text-left transition-colors sm:min-h-0"
                            style={{
                              backgroundColor: isActive
                                ? 'var(--bg-surface-elevated)'
                                : 'transparent',
                              color: isActive ? 'var(--text-primary)' : 'var(--text-secondary)',
                            }}
                          >
                            <div className="flex min-w-0 items-center gap-3">
                              <span
                                style={{
                                  color: isActive ? 'var(--accent-text)' : 'var(--text-muted)',
                                }}
                              >
                                {renderIcon(item.icon)}
                              </span>
                              <div className="min-w-0">
                                <div
                                  className={`truncate text-sm font-medium ${
                                    item.group === 'Extension Source' ? 'font-mono text-xs' : ''
                                  }`}
                                  style={{ color: 'var(--text-primary)' }}
                                >
                                  {item.label}
                                </div>
                                <div
                                  className="truncate text-xs"
                                  style={{ color: 'var(--text-muted)' }}
                                >
                                  {item.detail}
                                </div>
                              </div>
                            </div>
                            {item.shortcut && <kbd className="ds-kbd shrink-0">{item.shortcut}</kbd>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })
          )}
        </div>

        <div
          className="flex items-center justify-between border-t px-4 py-2 text-[11px]"
          style={{
            borderColor: 'var(--border-subtle)',
            backgroundColor: 'var(--bg-surface-subtle)',
            color: 'var(--text-muted)',
          }}
        >
          <span>Use arrow keys to select and Enter to run</span>
          <span>Esc to close</span>
        </div>
      </div>
    </div>
  );
}
