import { createChromeStorageAdapter } from './lib/storage.js';

const storage = createChromeStorageAdapter(chrome.storage.local);

const tabTitleInput = document.getElementById('tabTitleInput');
const tabUrlInput = document.getElementById('tabUrlInput');
const tagsInput = document.getElementById('tagsInput');
const collectionChipsEl = document.getElementById('collectionChips');
const saveTabForm = document.getElementById('saveTabForm');
const saveToHubBtn = document.getElementById('saveToHubBtn');
const syncNowBtn = document.getElementById('syncNowBtn');
const importBookmarksBtn = document.getElementById('importBookmarksBtn');
const openOptionsBtn = document.getElementById('openOptionsBtn');
const themeToggleBtn = document.getElementById('themeToggleBtn');
const lastSyncedLabel = document.getElementById('lastSyncedLabel');
const statusBanner = document.getElementById('statusBanner');

let selectedCollectionId = null;
let currentTheme = 'system';

function showBanner(text, variant = 'success') {
  if (!text) {
    statusBanner.classList.add('hidden');
    return;
  }
  statusBanner.textContent = text;
  statusBanner.className = `m3-banner ${variant === 'error' ? 'm3-banner-error' : 'm3-banner-success'}`;
}

function formatSyncTime(iso) {
  if (!iso) return 'Never';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Never';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function applyTheme(theme) {
  currentTheme = theme || 'system';
  document.documentElement.setAttribute('data-theme', currentTheme);
  themeToggleBtn.textContent = currentTheme === 'dark' ? 'Light' : 'Dark';
}

function renderCollectionChips(collections) {
  collectionChipsEl.replaceChildren();

  const allOptions = [{ id: null, name: 'Unsorted' }, ...(collections || [])];
  for (const col of allOptions) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'm3-filter-chip';
    const isSelected = selectedCollectionId === col.id;
    chip.setAttribute('aria-pressed', String(isSelected));
    chip.textContent = isSelected ? `✓ ${col.name}` : col.name;
    chip.addEventListener('click', () => {
      selectedCollectionId = col.id;
      renderCollectionChips(collections);
    });
    collectionChipsEl.appendChild(chip);
  }
}

async function sendRuntimeMessage(message) {
  return chrome.runtime.sendMessage(message);
}

async function hydratePopup() {
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
    if (tab) {
      tabTitleInput.value = tab.title || '';
      tabUrlInput.value = tab.url || '';
    }
  } catch {
    // Ignore tab query errors on restricted chrome:// pages
  }

  const res = await sendRuntimeMessage({ type: 'GET_STATE' });
  if (res?.ok) {
    applyTheme(res.config?.theme);
    lastSyncedLabel.textContent = formatSyncTime(res.syncState?.last_synced_at);
    renderCollectionChips(res.syncState?.collections_cache || []);

    if (res.syncState?.last_error) {
      showBanner(res.syncState.last_error, 'error');
    } else if (!res.session?.access_token) {
      showBanner('Sign in via Options to enable Supabase sync.', 'error');
    }
  }
}

saveTabForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const rawUrl = tabUrlInput.value.trim();
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') {
      showBanner('Enter a valid URL starting with https:// or http://.', 'error');
      return;
    }
  } catch {
    showBanner('Enter a valid URL starting with https:// or http://.', 'error');
    return;
  }

  saveToHubBtn.disabled = true;
  saveToHubBtn.textContent = 'Saving...';

  const res = await sendRuntimeMessage({
    type: 'SAVE_CURRENT_TAB',
    payload: {
      title: tabTitleInput.value.trim(),
      url: rawUrl,
      collection_id: selectedCollectionId,
      tags: tagsInput.value,
    },
  });

  saveToHubBtn.disabled = false;
  saveToHubBtn.textContent = 'Save to Strato Sphere';

  if (res?.ok) {
    tagsInput.value = '';
    showBanner('Saved bookmark to Strato Sphere and Chrome Bookmarks.', 'success');
  } else {
    showBanner(res?.error || 'Could not save bookmark.', 'error');
  }
});

syncNowBtn.addEventListener('click', async () => {
  syncNowBtn.disabled = true;
  syncNowBtn.textContent = 'Syncing...';

  const res = await sendRuntimeMessage({ type: 'SYNC_NOW' });
  syncNowBtn.disabled = false;
  syncNowBtn.textContent = 'Sync Now';

  if (res?.ok) {
    lastSyncedLabel.textContent = formatSyncTime(res.summary?.syncedAt);
    const refreshed = await sendRuntimeMessage({ type: 'GET_STATE' });
    if (refreshed?.ok) {
      renderCollectionChips(refreshed.syncState?.collections_cache || []);
    }
    showBanner(
      `Synced: +${res.summary.bookmarksCreated} bookmarks, ${res.summary.bookmarksRemoved} removed.`,
      'success'
    );
  } else {
    showBanner(res?.error || res?.reason || 'Sync failed.', 'error');
  }
});

importBookmarksBtn.addEventListener('click', async () => {
  importBookmarksBtn.disabled = true;
  importBookmarksBtn.textContent = 'Importing...';

  const res = await sendRuntimeMessage({ type: 'IMPORT_CHROME_BOOKMARKS' });
  importBookmarksBtn.disabled = false;
  importBookmarksBtn.textContent = 'Import Chrome Bookmarks';

  if (res?.ok) {
    showBanner(
      `Imported ${res.importedCollections} folders and ${res.importedBookmarks} bookmarks.`,
      'success'
    );
  } else {
    showBanner(res?.error || 'Import failed.', 'error');
  }
});

openOptionsBtn.addEventListener('click', () => {
  chrome.runtime.openOptionsPage();
});

themeToggleBtn.addEventListener('click', async () => {
  const next = currentTheme === 'dark' ? 'light' : 'dark';
  applyTheme(next);
  await storage.setConfig({ theme: next });
});

hydratePopup();
