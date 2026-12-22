import { ITEM_NOTE_MAX_LENGTH, SAVE_COPY } from '@strato/shared';
import { browser } from 'wxt/browser';
import { createDraftStore, draftMatches, isDraftExpired, type Draft } from '@/lib/draft';
import { webAppUrl } from '@/lib/env';
import { send, type Failure, type StateResponse } from '@/lib/messages';
import { buildCollectionPicker, selectPopupView, type PopupView } from '@/lib/popup-state';
import { savedSentence, type SavedItem } from '@/lib/saved';
import type { SyncSummary } from '@/lib/storage';
import { $, applyTheme, formatTime, openOptions, setStatus, withBusy } from '@/lib/ui';

type Mode = 'page' | 'area';

const titleInput = $<HTMLInputElement>('titleInput');
const noteInput = $<HTMLTextAreaElement>('noteInput');
const tagsInput = $<HTMLInputElement>('tagsInput');
const collectionSelect = $<HTMLSelectElement>('collectionSelect');
const form = $<HTMLFormElement>('saveForm');
const saveBtn = $<HTMLButtonElement>('saveBtn');
const syncBtn = $<HTMLButtonElement>('syncNowBtn');
const reselectBtn = $<HTMLButtonElement>('reselectBtn');
const thumbImg = $<HTMLImageElement>('thumbImg');
const lastSynced = $<HTMLSpanElement>('lastSyncedLabel');
const notices = $<HTMLDivElement>('notices');
const areaError = $<HTMLParagraphElement>('areaError');
const modeRadios = [...document.querySelectorAll<HTMLInputElement>('input[name=mode]')];

const drafts = createDraftStore();
const webApp = webAppUrl();
/** The tab being saved: the active one, or the draft's tab in the fallback window. */
let page: { tabId: number | undefined; url: string } = { tabId: undefined, url: '' };
/** Set while a captured area is attached to this page. */
let areaDraft: Draft | null = null;
/** Looked up ahead of the click: sidePanel.open() must be the first thing the click does. */
let panelWindowId: number | undefined;

$('saveHeading').textContent = SAVE_COPY.heading;
for (const [id, text] of [
  ['titleInput', SAVE_COPY.title],
  ['noteInput', SAVE_COPY.note],
  ['collectionSelect', SAVE_COPY.collection],
  ['tagsInput', SAVE_COPY.tags],
]) {
  document.querySelector(`label[for=${id}]`)!.textContent = text;
}
$('tagsHint').textContent = SAVE_COPY.tagsHint;
saveBtn.textContent = SAVE_COPY.save;
noteInput.maxLength = ITEM_NOTE_MAX_LENGTH;

const views: Record<PopupView | 'loading', HTMLElement> = {
  loading: $('loadingView'),
  'not-configured': $('notConfiguredView'),
  'signed-out': $('signedOutView'),
  'unsupported-page': $('unsupportedView'),
  ready: $('readyView'),
  'load-error': $('loadingView'),
};

function say(text: string, variant: 'success' | 'error' = 'success') {
  setStatus(notices, text, variant);
  notices.scrollIntoView({ block: 'nearest' });
}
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

const currentMode = (): Mode => (modeRadios.find((r) => r.checked)?.value as Mode) ?? 'page';

function showMode(mode: Mode) {
  for (const radio of modeRadios) radio.checked = radio.value === mode;
  const area = mode === 'area';
  $('thumb').hidden = !area;
  $('pageHost').hidden = area;
  reselectBtn.hidden = !area;
  const image = areaDraft?.image;
  thumbImg.hidden = !image;
  $('thumbEmpty').hidden = Boolean(image);
  if (image) thumbImg.src = image;
  else thumbImg.removeAttribute('src');
  reselectBtn.textContent = image ? 'Select again' : 'Select area';
}

const fieldValues = () => ({
  title: titleInput.value,
  note: noteInput.value,
  collection_id: collectionSelect.value,
  tags: tagsInput.value,
});

/** Keeps a captured area's typed values if the popup is closed before saving. */
function persistDraft() {
  if (!areaDraft) return;
  areaDraft = { ...areaDraft, ...fieldValues(), mode: currentMode() };
  void drafts.set(areaDraft);
}

async function startAreaCapture() {
  if (page.tabId === undefined) return;
  areaError.textContent = '';
  await drafts.set({
    ...fieldValues(),
    tabId: page.tabId,
    url: page.url,
    status: 'selecting',
    mode: 'area',
    savedAt: Date.now(),
  });
  const res = await send({ type: 'START_AREA_CAPTURE', tabId: page.tabId });
  if (res.ok) return window.close();
  await drafts.clear();
  areaDraft = null;
  showMode('page');
  areaError.textContent = failure(res, 'Could not start the selection.');
}

async function showAlreadySaved(url: string) {
  const res = await send<{ ok: true; item: SavedItem | null }>({ type: 'FIND_SAVED', url });
  const item = res.ok ? (res as { item: SavedItem | null }).item : null;
  if (!item) return;
  const text = document.createElement('span');
  text.textContent = savedSentence(item);
  const parts: HTMLElement[] = [text];
  if (webApp) {
    const link = document.createElement('a');
    link.href = `${webApp}/?item=${encodeURIComponent(item.id)}`;
    link.target = '_blank';
    link.rel = 'noreferrer';
    link.textContent = 'See it';
    parts.push(link);
  }
  $('savedNotice').replaceChildren(...parts);
}

async function hydrate() {
  if (webApp) {
    const link = $<HTMLAnchorElement>('libraryLink');
    link.href = webApp;
    link.hidden = false;
  }
  const res = await send<StateResponse>({ type: 'GET_STATE' });
  let draft = await drafts.get().catch(() => null);
  if (draft && isDraftExpired(draft)) {
    await drafts.clear();
    draft = null;
  }
  let tab: { id?: number; windowId?: number; title?: string; url?: string } | undefined;
  try {
    const fallback = new URLSearchParams(location.search).has('draft');
    if (fallback && draft) tab = await browser.tabs.get(draft.tabId);
    else [tab] = await browser.tabs.query({ active: true, currentWindow: true });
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
  if (view === 'ready' || view === 'unsupported-page') await offerFind(tab?.windowId);
  if (view !== 'ready') return;
  const url = tab!.url!;
  page = { tabId: tab!.id, url };
  const restored = draftMatches(draft, url) ? draft : null;
  titleInput.value = restored?.title ?? tab?.title ?? '';
  noteInput.value = restored?.note ?? '';
  tagsInput.value = restored?.tags ?? '';
  const host = $('pageHost');
  host.textContent = new URL(url).host;
  host.title = url;
  lastSynced.textContent = formatTime(state.syncState.last_synced_at);
  renderCollections(state.syncState, restored ? restored.collection_id || null : state.syncState.last_collection_id);
  // A saved choice of Inbox must not be replaced by the last-used collection.
  if (restored && !restored.collection_id) collectionSelect.value = '';
  areaDraft = restored?.status === 'ready' ? restored : null;
  showMode(areaDraft?.mode ?? 'page');
  // Restored once; a draft that is still "selecting" belongs to the overlay.
  if (restored?.status === 'cancelled') await drafts.clear();
  if (restored?.error) say(restored.error, 'error');
  else if (state.syncState.last_error) say(state.syncState.last_error, 'error');
  void showAlreadySaved(url);
}

async function offerFind(windowId: number | undefined) {
  if (!browser.sidePanel) return;
  panelWindowId = windowId ?? (await browser.windows.getCurrent().catch(() => undefined))?.id;
  $('findBtn').hidden = panelWindowId === undefined;
}

$('findBtn').addEventListener('click', () => {
  if (panelWindowId === undefined) return;
  browser.sidePanel.open({ windowId: panelWindowId }).then(
    () => window.close(),
    () => say('Could not open Find.', 'error'),
  );
});

// Arrow keys move through a radio group, so they only show Area; closing the popup to select
// needs a click, Space or the button.
let arrowKey = false;
for (const radio of modeRadios) {
  radio.addEventListener('keydown', (e) => {
    arrowKey = e.key.startsWith('Arrow');
  });
  radio.addEventListener('keyup', () => (arrowKey = false));
  radio.addEventListener('click', () => {
    areaError.textContent = '';
    const mode = radio.value as Mode;
    showMode(mode);
    persistDraft();
    if (mode === 'area' && !areaDraft && !arrowKey) void startAreaCapture();
  });
}
reselectBtn.addEventListener('click', () => void startAreaCapture());
form.addEventListener('input', (e) => {
  if ((e.target as HTMLInputElement).name !== 'mode') persistDraft();
});
collectionSelect.addEventListener('change', () => {
  syncCollectionTitle();
  persistDraft();
});

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const mode = currentMode();
  if (mode === 'area' && !areaDraft) {
    reselectBtn.focus();
    return say('Select an area first.', 'error');
  }
  setStatus(notices, '');
  const payload = {
    url: page.url,
    title: titleInput.value.trim(),
    note: noteInput.value,
    collection_id: collectionSelect.value || null,
    tags: tagsInput.value,
  };
  const res = await withBusy(saveBtn, SAVE_COPY.saving, () =>
    send(mode === 'area' ? { type: 'SAVE_AREA', payload } : { type: 'SAVE_CURRENT_TAB', payload }),
  );
  if (!res.ok) return say(failure(res, mode === 'area' ? 'Could not save the area.' : 'Could not save the page.'), 'error');
  noteInput.value = '';
  tagsInput.value = '';
  areaDraft = null;
  await drafts.clear();
  showMode('page');
  say(mode === 'area' ? `${SAVE_COPY.saved}.` : `${SAVE_COPY.saved} and your bookmarks.`);
  await refreshState();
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
