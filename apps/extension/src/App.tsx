import { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import { Moon, Search, Sun } from 'lucide-react';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { CommandPalette } from './components/CommandPalette';
import { PopupView } from './components/PopupView';
import { OptionsView } from './components/OptionsView';
import { SyncLabView } from './components/SyncLabView';
import { ExtensionFilesView } from './components/ExtensionFilesView';
import { EXTENSION_SOURCE_FILES, downloadExtensionZip } from './lib/extensionBundle';
import {
  hubRuntime,
  type ExtensionConfig,
  type RuntimeSnapshot,
} from './lib/hubRuntime';

const TAB_LABELS: Record<WorkspaceTab, string> = {
  popup: 'Action Popup',
  options: 'Extension Options',
  'sync-lab': 'Media & Sync',
  files: 'Extension Files',
};

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('popup');
  const [selectedSourcePath, setSelectedSourcePath] = useState(EXTENSION_SOURCE_FILES[0].path);
  const [paletteOpen, setPaletteOpen] = useState(false);
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const refreshSnapshot = useCallback(async () => {
    const next = await hubRuntime.getSnapshot();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    refreshSnapshot();
    const unsubscribe = hubRuntime.subscribe(() => {
      refreshSnapshot();
    });
    return unsubscribe;
  }, [refreshSnapshot]);

  const isDark = snapshot?.config.theme === 'dark';

  useEffect(() => {
    const root = document.documentElement;
    if (isDark) {
      root.classList.add('dark');
    } else {
      root.classList.remove('dark');
    }
  }, [isDark]);

  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault();
        setPaletteOpen((prev) => !prev);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, []);

  const handleToggleTheme = useCallback(async () => {
    const nextTheme = isDark ? 'light' : 'dark';
    await hubRuntime.updateConfig({ theme: nextTheme });
    await refreshSnapshot();
  }, [isDark, refreshSnapshot]);

  const handleSaveConfig = useCallback(
    async (partial: Partial<ExtensionConfig>) => {
      await hubRuntime.updateConfig(partial);
      await refreshSnapshot();
    },
    [refreshSnapshot]
  );

  const handleDownloadZip = useCallback(async () => {
    setDownloadingZip(true);
    try {
      await downloadExtensionZip();
    } finally {
      setDownloadingZip(false);
    }
  }, []);

  const handleOpenSourceFile = useCallback((path: string) => {
    setSelectedSourcePath(path);
    setActiveTab('files');
  }, []);

  const handleRunSyncFromPalette = useCallback(async () => {
    await hubRuntime.syncNow();
    await refreshSnapshot();
  }, [refreshSnapshot]);

  if (!snapshot) {
    return (
      <div className="ds-canvas flex min-h-screen items-center justify-center p-6 text-sm">
        Loading Strato Sphere...
      </div>
    );
  }

  return (
    <div className="ds-canvas flex min-h-screen flex-col">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>

      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadZip={handleDownloadZip}
        downloadingZip={downloadingZip}
      />

      {/* Secondary Workspace Toolbar (Breadcrumb, Cmd+K Command Trigger, Global Theme Switch) */}
      <div
        className="border-b"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface-subtle)',
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-3 px-4 py-2 sm:px-6">
          <div
            className="flex items-center gap-2 text-xs"
            style={{ color: 'var(--text-muted)' }}
          >
            <span>Workspace</span>
            <span aria-hidden="true">/</span>
            <span className="font-medium" style={{ color: 'var(--text-primary)' }}>
              {TAB_LABELS[activeTab]}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPaletteOpen(true)}
              aria-label="Open command palette"
              className="ds-btn-ghost inline-flex min-h-11 items-center gap-2.5 px-3 text-xs whitespace-nowrap sm:h-8 sm:min-h-0"
            >
              <Search className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Quick jump...</span>
              <kbd className="ds-kbd hidden sm:inline-flex">⌘K</kbd>
            </button>

            <button
              type="button"
              onClick={handleToggleTheme}
              aria-label={isDark ? 'Switch to Light theme' : 'Switch to Dark theme'}
              className="ds-btn-ghost inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap sm:h-8 sm:min-h-0"
            >
              {isDark ? (
                <>
                  <Sun className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Light</span>
                </>
              ) : (
                <>
                  <Moon className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Dark</span>
                </>
              )}
            </button>
          </div>
        </div>
      </div>

      <main id="main-content" tabIndex={-1} className="flex-1 focus:outline-none">
        <motion.div
          key={activeTab}
          initial={{ opacity: 0, y: 6 }}
          animate={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        >
          {activeTab === 'popup' && (
            <PopupView
              snapshot={snapshot}
              isDark={isDark}
              onToggleTheme={handleToggleTheme}
              onOpenOptions={() => setActiveTab('options')}
              onSaveTab={async (payload) => {
                try {
                  const res = await hubRuntime.saveTab(payload);
                  await refreshSnapshot();
                  return res;
                } catch (err) {
                  return {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  };
                }
              }}
              onSyncNow={async () => {
                const res = await hubRuntime.syncNow();
                await refreshSnapshot();
                return res;
              }}
              onImportChrome={async () => {
                const res = await hubRuntime.importChromeBookmarks();
                await refreshSnapshot();
                return res;
              }}
            />
          )}

          {activeTab === 'options' && (
            <OptionsView
              snapshot={snapshot}
              isDark={isDark}
              onSaveConfig={handleSaveConfig}
              onSignIn={async (email, password) => {
                await hubRuntime.signIn(email, password);
                await refreshSnapshot();
              }}
              onSignOut={async () => {
                await hubRuntime.signOut();
                await refreshSnapshot();
              }}
              onRefreshJwt={async () => {
                await hubRuntime.refreshJwt();
                await refreshSnapshot();
              }}
            />
          )}

          {activeTab === 'sync-lab' && (
            <SyncLabView
              snapshot={snapshot}
              onUploadImageFile={async (file, title) => {
                try {
                  const { uploadRecord } = await hubRuntime.uploadImageFileToHub(file, title);
                  await refreshSnapshot();
                  return {
                    ok: true,
                    path: uploadRecord.path,
                    dimensions: `${uploadRecord.originalWidth}x${uploadRecord.originalHeight} -> ${uploadRecord.width}x${uploadRecord.height}`,
                  };
                } catch (err) {
                  return {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  };
                }
              }}
              onAddRemoteCollection={async (name, parentId) => {
                try {
                  await hubRuntime.addRemoteCollection(name, parentId);
                  await refreshSnapshot();
                  return { ok: true };
                } catch (err) {
                  return {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  };
                }
              }}
              onAddRemoteLink={async (title, url, collectionId, tags) => {
                try {
                  await hubRuntime.addRemoteLinkItem(title, url, collectionId, tags);
                  await refreshSnapshot();
                  return { ok: true };
                } catch (err) {
                  return {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  };
                }
              }}
              onToggleDeleteItem={async (itemId) => {
                try {
                  await hubRuntime.toggleSoftDeleteItem(itemId);
                  await refreshSnapshot();
                  return { ok: true };
                } catch (err) {
                  return {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  };
                }
              }}
              onToggleDeleteCollection={async (colId) => {
                try {
                  await hubRuntime.toggleSoftDeleteCollection(colId);
                  await refreshSnapshot();
                  return { ok: true };
                } catch (err) {
                  return {
                    ok: false,
                    error: err instanceof Error ? err.message : String(err),
                  };
                }
              }}
              onSyncNow={async () => {
                const res = await hubRuntime.syncNow();
                await refreshSnapshot();
                return res;
              }}
            />
          )}

          {activeTab === 'files' && (
            <ExtensionFilesView
              onDownloadZip={handleDownloadZip}
              downloadingZip={downloadingZip}
              selectedPath={selectedSourcePath}
              onSelectPath={setSelectedSourcePath}
            />
          )}
        </motion.div>
      </main>

      <footer
        className="mt-12 border-t"
        style={{
          borderColor: 'var(--border-subtle)',
          backgroundColor: 'var(--bg-surface-subtle)',
        }}
      >
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-4 px-4 py-5 text-xs sm:px-6">
          <div className="flex items-center gap-2" style={{ color: 'var(--text-secondary)' }}>
            <span className="font-semibold" style={{ color: 'var(--text-primary)' }}>
              Strato Sphere
            </span>
            <span aria-hidden="true">·</span>
            <span>Manifest V3 Chrome Extension Workbench</span>
          </div>

          <div className="flex flex-wrap items-center gap-4" style={{ color: 'var(--text-muted)' }}>
            <button
              type="button"
              onClick={() => setActiveTab('popup')}
              className="transition-colors hover:text-[var(--text-primary)]"
            >
              Popup
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('options')}
              className="transition-colors hover:text-[var(--text-primary)]"
            >
              Options
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('sync-lab')}
              className="transition-colors hover:text-[var(--text-primary)]"
            >
              Media &amp; Sync
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('files')}
              className="transition-colors hover:text-[var(--text-primary)]"
            >
              Extension Files
            </button>
          </div>
        </div>
      </footer>

      <CommandPalette
        open={paletteOpen}
        isDark={isDark}
        onClose={() => setPaletteOpen(false)}
        onSelectTab={setActiveTab}
        onOpenSourceFile={handleOpenSourceFile}
        onToggleTheme={handleToggleTheme}
        onRunSync={handleRunSyncFromPalette}
        onDownloadZip={handleDownloadZip}
      />
    </div>
  );
}
