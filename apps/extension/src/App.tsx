import { useCallback, useEffect, useState } from 'react';
import { TopBar, type WorkspaceTab } from './components/TopBar';
import { PopupView } from './components/PopupView';
import { OptionsView } from './components/OptionsView';
import { SyncLabView } from './components/SyncLabView';
import { ExtensionFilesView } from './components/ExtensionFilesView';
import {
  simulatorRuntime,
  type ExtensionConfig,
  type RuntimeSnapshot,
} from './lib/simulatorRuntime';
import { downloadExtensionZip } from './lib/extensionBundle';

export default function App() {
  const [activeTab, setActiveTab] = useState<WorkspaceTab>('popup');
  const [snapshot, setSnapshot] = useState<RuntimeSnapshot | null>(null);
  const [downloadingZip, setDownloadingZip] = useState(false);

  const refreshSnapshot = useCallback(async () => {
    const next = await simulatorRuntime.getSnapshot();
    setSnapshot(next);
  }, []);

  useEffect(() => {
    refreshSnapshot();
    const unsubscribe = simulatorRuntime.subscribe(() => {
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
    await simulatorRuntime.updateConfig({ theme: nextTheme });
    await refreshSnapshot();
  }

  async function handleSaveConfig(partial: Partial<ExtensionConfig>) {
    await simulatorRuntime.updateConfig(partial);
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
        Loading Hub Sync workspace...
      </div>
    );
  }

  return (
    <div className="m3-surface min-h-screen">
      <TopBar
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        onDownloadZip={handleDownloadZip}
        downloadingZip={downloadingZip}
      />

      <main>
        {activeTab === 'popup' && (
          <PopupView
            snapshot={snapshot}
            isDark={isDark}
            onToggleTheme={handleToggleTheme}
            onOpenOptions={() => setActiveTab('options')}
            onSaveTab={async (payload) => {
              try {
                const res = await simulatorRuntime.saveTab(payload);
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
              const res = await simulatorRuntime.syncNow();
              await refreshSnapshot();
              return res;
            }}
            onImportChrome={async () => {
              const res = await simulatorRuntime.importChromeBookmarks();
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
              await simulatorRuntime.signIn(email, password);
              await refreshSnapshot();
            }}
            onSignOut={async () => {
              await simulatorRuntime.signOut();
              await refreshSnapshot();
            }}
            onRefreshJwt={async () => {
              await simulatorRuntime.refreshJwt();
              await refreshSnapshot();
            }}
            onResetDemo={() => {
              simulatorRuntime.resetDemo();
              refreshSnapshot();
            }}
          />
        )}

        {activeTab === 'sync-lab' && (
          <SyncLabView
            snapshot={snapshot}
            onSaveContextImage={async (args) => {
              try {
                const { uploadRecord } = await simulatorRuntime.saveImageViaContextMenu(args);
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
              await simulatorRuntime.addRemoteCollection(name, parentId);
              await refreshSnapshot();
            }}
            onAddRemoteLink={async (title, url, collectionId, tags) => {
              await simulatorRuntime.addRemoteLinkItem(title, url, collectionId, tags);
              await refreshSnapshot();
            }}
            onToggleDeleteItem={async (itemId) => {
              await simulatorRuntime.toggleSoftDeleteItem(itemId);
              await refreshSnapshot();
            }}
            onToggleDeleteCollection={async (colId) => {
              await simulatorRuntime.toggleSoftDeleteCollection(colId);
              await refreshSnapshot();
            }}
            onSyncNow={async () => {
              const res = await simulatorRuntime.syncNow();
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
