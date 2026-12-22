import { browser } from 'wxt/browser';
import { send, type Failure, type StateResponse } from '@/lib/messages';
import { buildCollectionPicker, selectPopupView, type PopupView } from '@/lib/popup-state';
import type { SyncSummary } from '@/lib/storage';
import { $, applyTheme, formatTime, openOptions, setStatus, withBusy } from '@/lib/ui';

const titleInput = $<HTMLInputElement>('tabTitleInput');
const urlInput = $<HTMLInputElement>('tabUrlInput');
const tagsInput = $<HTMLInputElement>('tagsInput');
const collectionSelect = $<HTMLSelectElement>('collectionSelect');
const form = $<HTMLFormElement>('saveTabForm');
const saveBtn = $<HTMLButtonElement>('saveBtn');
const syncBtn = $<HTMLButtonElement>('syncNowBtn');
const lastSynced = $<HTMLSpanElement>('lastSyncedLabel');
const notices = $<HTMLDivElement>('notices');

const views: Record<PopupView | 'loading', HTMLElement> = {
  loading: $('loadingView'),
  'not-configured': $('notConfiguredView'),
  'signed-out': $('signedOutView'),
  'unsupported-page': $('unsupportedView'),
  ready: $('readyView'),
  'load-error': $('loadingView'),
};

const say = (text: string, variant: 'success' | 'error' = 'success') => setStatus(notices, text, variant);
const failure = (res: unknown, fallback: string) => {
  const f = res as Failure;
  return f.error || f.reason || fallback;
};

function show(view: PopupView) {
  for (const el of new Set(Object.values(views))) el.hidden = true;
  views[view].hidden = false;
  $('view').removeAttribute('aria-busy');
}

function renderCollections({ collections_cache, recent_collection_ids }: StateResponse['syncState'], preferredId: string | null) {
  const { groups, selected } = buildCollectionPicker(collections_cache, recent_collection_ids, preferredId);
  collectionSelect.replaceChildren(
    ...groups.flatMap((group) => {
      const options = group.options.map((o) => new Option(o.label, o.value));
      if (!group.label) return options;
      const el = document.createElement('optgroup');
      el.label = group.label;
      el.append(...options);
      return [el];
    }),
  );
  collectionSelect.value = selected;
  syncCollectionTitle();
}

/** Redraws from fresh state, keeping the current choice. */
async function refreshState() {
  const state = await send<StateResponse>({ type: 'GET_STATE' });
  if (!state.ok) return;
  const { syncState } = state as StateResponse;
  lastSynced.textContent = formatTime(syncState.last_synced_at);
  renderCollections(syncState, collectionSelect.value || null);
}

/** The full name of a clipped selection stays available on hover. */
function syncCollectionTitle() {
  collectionSelect.title = collectionSelect.selectedOptions[0]?.text ?? '';
}

function summaryText(s: SyncSummary | null | undefined): string {
  if (!s) return 'Synced.';
  return `Synced: +${s.bookmarksCreated} bookmarks, ${s.bookmarksUpdated} updated, ${s.bookmarksRemoved} removed.`;
}

function syncUrlTitle() {
  urlInput.title = urlInput.value;
}

async function hydrate() {
  const res = await send<StateResponse>({ type: 'GET_STATE' });
  let tab: { title?: string; url?: string } | undefined;
  try {
    [tab] = await browser.tabs.query({ active: true, currentWindow: true });
  } catch {
    // no tab access: treated as an unsupported page
  }
  if (!res.ok) {
    show('load-error');
    $('loadingView').textContent = 'Strato could not start.';
    return say(failure(res, 'Could not load state.'), 'error');
  }
  const state = res as StateResponse;
  applyTheme(state.config.theme);
  const view = selectPopupView({ state: { configured: state.configured, signedIn: Boolean(state.session) }, tabUrl: tab?.url });
  show(view);
  if (view !== 'ready') return;
  titleInput.value = tab?.title ?? '';
  urlInput.value = tab?.url ?? '';
  syncUrlTitle();
  lastSynced.textContent = formatTime(state.syncState.last_synced_at);
  renderCollections(state.syncState, state.syncState.last_collection_id);
  if (state.syncState.last_error) say(state.syncState.last_error, 'error');
}

urlInput.addEventListener('input', syncUrlTitle);
collectionSelect.addEventListener('change', syncCollectionTitle);

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const url = urlInput.value.trim();
  if (!/^https?:\/\//i.test(url)) {
    urlInput.focus();
    return say('Enter a URL starting with https:// or http://.', 'error');
  }
  const res = await withBusy(saveBtn, 'Saving\u2026', () =>
    send({
      type: 'SAVE_CURRENT_TAB',
      payload: { title: titleInput.value.trim(), url, collection_id: collectionSelect.value || null, tags: tagsInput.value },
    }),
  );
  if (res.ok) {
    tagsInput.value = '';
    say('Saved to Strato and your bookmarks.');
    await refreshState();
  } else say(failure(res, 'Could not save the page.'), 'error');
});

syncBtn.addEventListener('click', async () => {
  const res = await withBusy(syncBtn, 'Syncing\u2026', () => send<{ ok: true; summary: SyncSummary }>({ type: 'SYNC_NOW' }));
  if (res.ok) {
    say(summaryText((res as { summary?: SyncSummary }).summary));
    await refreshState();
  } else say(failure(res, 'Sync failed.'), 'error');
});

$('signInBtn').addEventListener('click', () => {
  openOptions();
  window.close();
});
$('openOptionsBtn').addEventListener('click', openOptions);

void hydrate();
