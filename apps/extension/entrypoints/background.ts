import { browser } from 'wxt/browser';
import { createAreaCapture } from '@/lib/capture';
import { createDraftStore } from '@/lib/draft';
import { onBookmarkChanged, onBookmarkCreated, onBookmarkMoved, onBookmarkRemoved } from '@/lib/bookmark-events';
import { SUPABASE_ANON_KEY, SUPABASE_URL } from '@/lib/env';
import { createMessageListener } from '@/lib/handlers';
import { saveImageFromContextMenu, CONTEXT_MENU_SAVE_IMAGE } from '@/lib/save-image';
import { createStorage, STORAGE_KEYS } from '@/lib/storage';
import { runIncrementalSync, type SyncContext } from '@/lib/sync-engine';
import { createStratoApi, createStratoClient } from '@/lib/supabase';
import { errorMessage } from '@/lib/util';

const SYNC_ALARM = 'strato-periodic-sync';
const ICON = 'icons/icon128.png';
const FIND_COMMAND = 'find-in-strato';

export default defineBackground(() => {
  const storage = createStorage();
  const configured = Boolean(SUPABASE_URL && SUPABASE_ANON_KEY);

  let cached: (SyncContext & { api: ReturnType<typeof createStratoApi> }) | null = null;
  const getContext = () => {
    cached ??= { storage, bookmarks: browser.bookmarks, api: createStratoApi(createStratoClient()) };
    return cached;
  };
  /** For event handlers: never throws when unconfigured, they just do nothing. */
  const tryContext = () => (configured ? getContext() : null);

  async function scheduleAlarm() {
    const { syncIntervalMinutes } = await storage.getConfig();
    await browser.alarms.clear(SYNC_ALARM);
    browser.alarms.create(SYNC_ALARM, { delayInMinutes: syncIntervalMinutes, periodInMinutes: syncIntervalMinutes });
  }

  function registerContextMenu() {
    browser.contextMenus.removeAll(() => {
      browser.contextMenus.create({ id: CONTEXT_MENU_SAVE_IMAGE, title: 'Save image to Strato', contexts: ['image'] });
    });
  }

  function notify(title: string, message: string) {
    browser.notifications.create({ type: 'basic', iconUrl: browser.runtime.getURL(ICON as never), title, message });
  }

  const drafts = createDraftStore();
  const areaCapture = createAreaCapture({ drafts, notify });

  browser.runtime.onInstalled.addListener(() => {
    registerContextMenu();
    void scheduleAlarm();
  });
  browser.runtime.onStartup.addListener(() => void scheduleAlarm());

  browser.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[STORAGE_KEYS.CONFIG]) void scheduleAlarm();
  });

  browser.alarms.onAlarm.addListener((alarm) => {
    if (alarm.name !== SYNC_ALARM) return;
    const ctx = tryContext();
    if (ctx) void runIncrementalSync(ctx, 'alarm');
  });

  // Chrome -> Supabase. Handlers are serialised with sync and ignore echoes of our own writes.
  browser.bookmarks.onCreated.addListener((id) => {
    const ctx = tryContext();
    if (ctx) void onBookmarkCreated(ctx, id);
  });
  browser.bookmarks.onChanged.addListener((id) => {
    const ctx = tryContext();
    if (ctx) void onBookmarkChanged(ctx, id);
  });
  browser.bookmarks.onMoved.addListener((id) => {
    const ctx = tryContext();
    if (ctx) void onBookmarkMoved(ctx, id);
  });
  browser.bookmarks.onRemoved.addListener((id, info) => {
    const ctx = tryContext();
    if (ctx) void onBookmarkRemoved(ctx, id, info.node);
  });

  browser.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId !== CONTEXT_MENU_SAVE_IMAGE || !info.srcUrl) return;
    // The first await inside saveImageFromContextMenu is the permission request, which needs the click's user gesture.
    void (async () => {
      try {
        const ctx = getContext();
        const { title } = await saveImageFromContextMenu(ctx.api, info, tab);
        await storage.setSyncState({ last_error: null });
        await storage.markLibraryChanged();
        notify('Saved to Strato', title);
      } catch (err) {
        const message = errorMessage(err);
        await storage.setSyncState({ last_error: `Image save failed: ${message}` });
        notify('Could not save image', message);
      }
    })();
  });

  // Opening the panel needs the key press's user gesture, so nothing is awaited first.
  browser.commands.onCommand.addListener((command, tab) => {
    if (command !== FIND_COMMAND || tab?.windowId === undefined) return;
    void browser.sidePanel.open({ windowId: tab.windowId });
  });

  browser.runtime.onMessage.addListener(
    createMessageListener(
      { storage, configured, getContext, drafts, startAreaCapture: areaCapture.start },
    ) as Parameters<typeof browser.runtime.onMessage.addListener>[0],
  );
});
