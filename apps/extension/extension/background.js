/**
 * Strato Sphere Manifest V3 Background Service Worker (ES Module)
 */

import { createChromeStorageAdapter, STORAGE_KEYS } from './lib/storage.js';
import { createSupabaseClient } from './lib/supabase.js';
import { compressImageBlob } from './lib/image-compress.js';
import {
  runIncrementalSync,
  saveCurrentTab,
  importChromeBookmarks,
  validateHttpUrl,
} from './lib/sync-engine.js';

const SYNC_ALARM_NAME = 'strato-sphere-periodic';
const CONTEXT_MENU_SAVE_IMAGE = 'save-image-to-hub';

const storage = createChromeStorageAdapter(chrome.storage.local);
const supabaseApi = createSupabaseClient(storage);

async function scheduleSyncAlarm() {
  const config = await storage.getConfig();
  const periodInMinutes = Math.max(1, Number(config.syncIntervalMinutes) || 10);
  await chrome.alarms.clear(SYNC_ALARM_NAME);
  chrome.alarms.create(SYNC_ALARM_NAME, {
    delayInMinutes: periodInMinutes,
    periodInMinutes,
  });
}

function registerContextMenus() {
  chrome.contextMenus.removeAll(() => {
    chrome.contextMenus.create({
      id: CONTEXT_MENU_SAVE_IMAGE,
      title: 'Save image to Strato Sphere',
      contexts: ['image'],
    });
  });
}

chrome.runtime.onInstalled.addListener(async () => {
  registerContextMenus();
  await scheduleSyncAlarm();
});

chrome.runtime.onStartup.addListener(async () => {
  registerContextMenus();
  await scheduleSyncAlarm();
});

chrome.storage.onChanged.addListener((changes, areaName) => {
  if (areaName === 'local' && changes[STORAGE_KEYS.CONFIG]) {
    scheduleSyncAlarm();
  }
});

chrome.alarms.onAlarm.addListener(async (alarm) => {
  if (alarm.name !== SYNC_ALARM_NAME) return;
  const session = await storage.getSession();
  if (!session?.access_token) return;
  await runIncrementalSync({
    storage,
    bookmarksApi: chrome.bookmarks,
    supabaseApi,
    owner: 'alarm',
  });
});

// Prevent programmatic sync writes from causing duplicate bookmark feedback loops.
async function handleLocalBookmarkMutation(eventType, id) {
  if (await storage.isSyncLocked()) {
    return;
  }
  const state = await storage.getSyncState();
  if (eventType === 'removed') {
    const nextItems = { ...state.sync_map.items };
    const nextCols = { ...state.sync_map.collections };
    let mutated = false;
    for (const [itemId, chromeId] of Object.entries(nextItems)) {
      if (chromeId === id) {
        delete nextItems[itemId];
        mutated = true;
      }
    }
    for (const [colId, chromeId] of Object.entries(nextCols)) {
      if (chromeId === id) {
        delete nextCols[colId];
        mutated = true;
      }
    }
    if (mutated) {
      await storage.setSyncState({
        sync_map: { items: nextItems, collections: nextCols },
      });
    }
  }
}

chrome.bookmarks.onCreated.addListener((id) => {
  handleLocalBookmarkMutation('created', id);
});
chrome.bookmarks.onChanged.addListener((id) => {
  handleLocalBookmarkMutation('changed', id);
});
chrome.bookmarks.onMoved.addListener((id) => {
  handleLocalBookmarkMutation('moved', id);
});
chrome.bookmarks.onRemoved.addListener((id) => {
  handleLocalBookmarkMutation('removed', id);
});

chrome.contextMenus.onClicked.addListener(async (info, tab) => {
  if (info.menuItemId !== CONTEXT_MENU_SAVE_IMAGE || !info.srcUrl) return;

  try {
    const safeSrcUrl = validateHttpUrl(info.srcUrl);
    if (!safeSrcUrl) {
      throw new Error('Only http:// and https:// image URLs can be saved.');
    }

    const imgResponse = await fetch(safeSrcUrl);
    if (!imgResponse.ok) {
      throw new Error(`Could not download image (${imgResponse.status})`);
    }
    const rawBlob = await imgResponse.blob();
    const compressed = await compressImageBlob(rawBlob, {
      maxDimension: 1600,
      quality: 0.85,
    });

    const urlTail = safeSrcUrl.split(/[?#]/)[0].split('/').pop() || 'capture';
    const baseName = urlTail.replace(/\.[^.]+$/, '') || 'capture';
    const filename = `${baseName}.${compressed.extension}`;

    const uploaded = await supabaseApi.uploadMedia({
      blob: compressed.blob,
      filename,
      contentType: compressed.contentType,
    });

    const safePageUrl = validateHttpUrl(info.pageUrl) || safeSrcUrl;
    await supabaseApi.createItem({
      type: 'image',
      title: tab?.title ? `Image from ${tab.title}` : filename,
      url: safePageUrl,
      media_path: uploaded.path,
      media_url: uploaded.publicUrl,
      tags: ['context-menu'],
    });

    await storage.setSyncState({ last_error: null });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    await storage.setSyncState({ last_error: `Image save failed: ${message}` });
  }
});

// Message Passing: always return true to keep the async response channel open.
chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
  (async () => {
    try {
      switch (message?.type) {
        case 'SYNC_NOW': {
          const result = await runIncrementalSync({
            storage,
            bookmarksApi: chrome.bookmarks,
            supabaseApi,
            owner: 'manual-popup',
          });
          sendResponse(result);
          break;
        }
        case 'IMPORT_CHROME_BOOKMARKS': {
          const result = await importChromeBookmarks({
            storage,
            bookmarksApi: chrome.bookmarks,
            supabaseApi,
            owner: 'manual-import',
          });
          sendResponse(result);
          break;
        }
        case 'SAVE_CURRENT_TAB': {
          const result = await saveCurrentTab({
            storage,
            bookmarksApi: chrome.bookmarks,
            supabaseApi,
            payload: message.payload,
            owner: 'popup-save',
          });
          sendResponse(result);
          break;
        }
        case 'GET_STATE': {
          const [config, session, syncState] = await Promise.all([
            storage.getConfig(),
            storage.getSession(),
            storage.getSyncState(),
          ]);
          sendResponse({ ok: true, config, session, syncState });
          break;
        }
        case 'REFRESH_SESSION': {
          const { session } = await supabaseApi.getValidSession(true);
          sendResponse({ ok: true, session });
          break;
        }
        default:
          sendResponse({ ok: false, error: `Unknown message type: ${message?.type}` });
      }
    } catch (err) {
      sendResponse({
        ok: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  })();

  return true;
});
