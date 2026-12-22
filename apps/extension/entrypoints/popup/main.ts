import { browser } from 'wxt/browser';
import { send, type Failure, type StateResponse } from '@/lib/messages';
import { createStorage, type CachedCollection, type Theme } from '@/lib/storage';
import type { SyncSummary } from '@/lib/storage';
import { $, applyTheme, formatTime, openOptions, setStatus, withBusy } from '@/lib/ui';

const storage = createStorage();

const titleInput = $<HTMLInputElement>('tabTitleInput');
const urlInput = $<HTMLInputElement>('tabUrlInput');
const tagsInput = $<HTMLInputElement>('tagsInput');
const chips = $<HTMLDivElement>('collectionChips');
const form = $<HTMLFormElement>('saveTabForm');
const saveBtn = $<HTMLButtonElement>('saveBtn');
const syncBtn = $<HTMLButtonElement>('syncNowBtn');
const importBtn = $<HTMLButtonElement>('importBtn');
const themeBtn = $<HTMLButtonElement>('themeToggleBtn');
const lastSynced = $<HTMLSpanElement>('lastSyncedLabel');
const status = $<HTMLDivElement>('status');

let selectedCollection: string | null = null;
let theme: Theme = 'system';

const say = (text: string, variant: 'success' | 'error' = 'success') => setStatus(status, text, variant);
const failure = (res: unknown, fallback: string) => {
  const f = res as Failure;
  return f.error || f.reason || fallback;
};

function renderTheme(next: Theme | undefined) {
  theme = applyTheme(next);
  const dark = isDark();
  themeBtn.textContent = dark ? 'Light' : 'Dark';
  themeBtn.setAttribute('aria-label', dark ? 'Switch to light theme' : 'Switch to dark theme');
}
const isDark = () => theme === 'dark' || (theme === 'system' && matchMedia('(prefers-color-scheme: dark)').matches);

function renderChips(collections: CachedCollection[]) {
  chips.replaceChildren();
  const options: { id: string | null; name: string }[] = [{ id: null, name: 'Unsorted' }, ...collections];
  for (const col of options) {
    const chip = document.createElement('button');
    chip.type = 'button';
    chip.className = 'm3-filter-chip';
    const selected = selectedCollection === col.id;
    chip.setAttribute('aria-pressed', String(selected));
    chip.textContent = selected ? `\u2713 ${col.name}` : col.name;
    chip.addEventListener('click', () => {
      selectedCollection = col.id;
      renderChips(collections);
      chips.querySelectorAll<HTMLButtonElement>('button')[options.indexOf(col)]?.focus();
    });
    chips.append(chip);
  }
}

function summaryText(s: SyncSummary | null | undefined): string {
  if (!s) return 'Synced.';
  return `Synced: +${s.bookmarksCreated} bookmarks, ${s.bookmarksUpdated} updated, ${s.bookmarksRemoved} removed.`;
}

async function refresh(announce = true) {
  const res = await send<StateResponse>({ type: 'GET_STATE' });
  if (!res.ok) return say(failure(res, 'Could not load state.'), 'error');
  const state = res as StateResponse;
  renderTheme(state.config.theme);
  lastSynced.textContent = formatTime(state.syncState.last_synced_at);
  renderChips(state.syncState.collections_cache);
  if (!announce) return;
  if (!state.configured) say('This build has no Supabase project configured.', 'error');
  else if (!state.session) say('Sign in from Options to enable sync.', 'error');
  else if (state.syncState.last_error) say(state.syncState.last_error, 'error');
}

async function hydrate() {
  try {
    const [tab] = await browser.tabs.query({ active: true, currentWindow: true });
    titleInput.value = tab?.title ?? '';
    urlInput.value = tab?.url ?? '';
  } catch {
    // restricted pages: leave the fields empty
  }
  await refresh();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = urlInput.value.trim();
  if (!/^https?:\/\//i.test(url)) return say('Enter a URL starting with https:// or http://.', 'error');
  const res = await withBusy(saveBtn, 'Saving\u2026', () =>
    send({
      type: 'SAVE_CURRENT_TAB',
      payload: { title: titleInput.value.trim(), url, collection_id: selectedCollection, tags: tagsInput.value },
    }),
  );
  if (res.ok) {
    tagsInput.value = '';
    say('Saved to Strato and your bookmarks.');
  } else say(failure(res, 'Could not save the page.'), 'error');
});

syncBtn.addEventListener('click', async () => {
  const res = await withBusy(syncBtn, 'Syncing\u2026', () => send<{ ok: true; summary: SyncSummary }>({ type: 'SYNC_NOW' }));
  if (res.ok) {
    say(summaryText((res as { summary?: SyncSummary }).summary));
    await refresh(false);
  } else say(failure(res, 'Sync failed.'), 'error');
});

importBtn.addEventListener('click', async () => {
  const res = await withBusy(importBtn, 'Importing\u2026', () =>
    send<{ ok: true; importedCollections: number; importedBookmarks: number }>({ type: 'IMPORT_CHROME_BOOKMARKS' }),
  );
  if (res.ok) {
    const r = res as { importedCollections: number; importedBookmarks: number };
    say(`Imported ${r.importedCollections} folders and ${r.importedBookmarks} bookmarks.`);
  } else say(failure(res, 'Import failed.'), 'error');
});

$('openOptionsBtn').addEventListener('click', openOptions);

themeBtn.addEventListener('click', async () => {
  const next: Theme = isDark() ? 'light' : 'dark';
  renderTheme(next);
  await storage.setConfig({ theme: next });
});

void hydrate();
