import { useCallback, useEffect, useState } from 'react';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { PopupView } from './components/PopupView';
import { OptionsView } from './components/OptionsView';
import { SyncLabView } from './components/SyncLabView';
import { ExtensionFilesView } from './components/ExtensionFilesView';
import {
  hubRuntime,
  type ExtensionConfig,
  type RuntimeSnapshot,
} from './lib/hubRuntime';
import { downloadExtensionZip } from './lib/extensionBundle';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('popup');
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

  async function handleToggleTheme() {
    const nextTheme = isDark ? 'light' : 'dark';
    await hubRuntime.updateConfig({ theme: nextTheme });
    await refreshSnapshot();
  }

  async function handleSaveConfig(partial: Partial<ExtensionConfig>) {
    await hubRuntime.updateConfig(partial);
    await refreshSnapshot();
  }

  async function handleDownloadZip() {
    setDownloadingZip(true);
    try {
      await downloadExtensionZip();
    } finally {
      setDownloadingZip(false);
    }
  }

  if (!snapshot) {
    return (
      <div className="m3-surface flex min-h-screen items-center justify-center p-6 text-sm">
        Loading Strato Sphere...
      </div>
    );
  }

  return (
    <div className="m3-surface min-h-screen">
      <a href="#main-content" className="skip-link">
        Skip to main content
      </a>
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadZip={handleDownloadZip}
        downloadingZip={downloadingZip}
      />

      <main id="main-content" tabIndex={-1} className="focus:outline-none">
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
          />
        )}
      </main>
    </div>
  );
}
