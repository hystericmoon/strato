import {
  COLOR_FAMILIES,
  NO_FIND_CRITERIA,
  PATTERNS,
  PLATFORMS,
  SIGNED_URL_TTL_SECONDS,
  SWATCHES,
  SignedUrlCache,
  availableFacets,
  filterItems,
  parseSearch,
  type Facets,
  type FindCriteria,
  type Item,
} from '@strato/shared';
import { browser } from 'wxt/browser';
import { webAppUrl } from '@/lib/env';
import {
  BATCH_SIZE,
  activeFilters,
  countText,
  createLibraryStore,
  imageSource,
  itemFacts,
  itemHref,
  itemTitle,
  libraryHref,
  originalHref,
  relaxHint,
  sessionUserId,
  tileText,
  toggleFilter,
  withTimeout,
  type PanelState,
} from '@/lib/find-panel';
import { send, type LibraryResponse, type SignMediaResponse, type StateResponse } from '@/lib/messages';
import { STORAGE_KEYS, type Config } from '@/lib/storage';
import { $, applyTheme, openOptions } from '@/lib/ui';

/** The key supabase-js keeps the session under. */
const SESSION_KEY = `${STORAGE_KEYS.AUTH}:strato`;
const TYPING_DELAY_MS = 80;
const COUNT_SETTLE_MS = 500;

const webApp = webAppUrl();
const main = $('main');
const listView = $('listView');
const detailView = $<HTMLElement>('detailView');
const searchInput = $<HTMLInputElement>('searchInput');
const filtersBtn = $<HTMLButtonElement>('filtersBtn');
const filterPanel = $('filterPanel');
const activeList = $('activeFilters');
const resetBtn = $<HTMLButtonElement>('resetBtn');
const results = $('results');
const moreBtn = $<HTMLButtonElement>('moreBtn');
const count = $('count');
const stateBtn = $<HTMLButtonElement>('stateBtn');
const libraryLink = $<HTMLAnchorElement>('libraryLink');

let configured = true;
let find: FindCriteria = NO_FIND_CRITERIA;
let query = '';
let limit = BATCH_SIZE;
let matches: Item[] = [];
/** The open detail view and where to return to. */
let detail: { item: Item; scrollY: number } | null = null;
let cards = new WeakMap<Item, HTMLLIElement>();
let urls = createUrlCache();
let typingTimer: number | undefined;
let countTimer: number | undefined;

function createUrlCache() {
  return new SignedUrlCache(async (paths) => {
    const res = await withTimeout(send<SignMediaResponse>({ type: 'SIGN_MEDIA', paths }));
    if (!res.ok) throw new Error(res.error);
    return new Map(Object.entries((res as SignMediaResponse).urls));
  }, SIGNED_URL_TTL_SECONDS);
}

const store = createLibraryStore({
  load: () => withTimeout(send<LibraryResponse>({ type: 'LOAD_LIBRARY' })),
  onChange: (state, previous) => {
    if (state.status === 'signed-out' || (previous.userId && previous.userId !== state.userId)) forgetAccount();
    // A newly loaded library gives images that failed another chance.
    else if (previous.items !== state.items) for (const li of results.querySelectorAll('[data-failed]')) li.remove();
    render(state);
  },
});

/** Nothing of one account may stay on screen or in memory for the next. */
function forgetAccount() {
  window.clearTimeout(typingTimer);
  window.clearTimeout(countTimer);
  find = NO_FIND_CRITERIA;
  query = searchInput.value = '';
  $('clearSearchBtn').hidden = true;
  limit = BATCH_SIZE;
  matches = [];
  detail = null;
  cards = new WeakMap();
  urls = createUrlCache();
  results.replaceChildren();
  activeList.replaceChildren();
  filterPanel.replaceChildren();
  delete filterPanel.dataset.values;
  setFiltersOpen(false);
  count.textContent = '';
  $('detailBody').replaceChildren();
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text = ''): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text) node.textContent = text;
  return node;
}

function announce(text: string) {
  const announcer = $('announcer');
  if (announcer.textContent !== text) announcer.textContent = text;
}

// ---- Images ----

/** Gives an image its address, signing private media first; `fail` runs when there is none to show. */
async function loadImage(img: HTMLImageElement, item: Item, fail: () => void) {
  const source = imageSource(item);
  if (!source) return fail();
  img.onerror = () => {
    // A signed address can run out while a lazy image waits to be scrolled to: sign once more.
    if ('path' in source && !urls.get(source.path) && !img.dataset.retried) {
      img.dataset.retried = 'true';
      void loadImage(img, item, fail);
    } else fail();
  };
  if ('url' in source) {
    img.src = source.url;
    return;
  }
  const cache = urls;
  await cache.ensure([source.path]).catch(() => false);
  const url = cache.get(source.path);
  if (url) img.src = url;
  else fail();
}

/** Signs everything about to be shown in one request. */
function signAhead(items: Item[]): Promise<unknown> {
  return urls.ensure(items.flatMap((item) => item.media_path ?? [])).catch(() => false);
}

// ---- Results ----

function tile(item: Item): HTMLElement {
  const node = el('span', 'tile', tileText(item));
  node.setAttribute('aria-hidden', 'true');
  return node;
}

function createCard(item: Item): { li: HTMLLIElement; load(): void } {
  const li = el('li');
  const button = el('button', 'card-btn');
  button.type = 'button';
  button.dataset.id = item.id;
  const thumb = el('span', 'thumb');
  let load = () => {};
  if (imageSource(item)) {
    const img = el('img');
    img.alt = '';
    img.loading = 'lazy';
    thumb.append(img);
    load = () => void loadImage(img, item, () => {
      li.dataset.failed = 'true';
      thumb.replaceChildren(tile(item));
    });
  } else thumb.append(tile(item));
  button.append(thumb, el('span', 'card-title', itemTitle(item)));
  if (item.note?.trim()) button.append(el('span', 'card-note', item.note));
  button.addEventListener('click', () => openDetail(item));
  li.append(button);
  return { li, load };
}

/** Moves only the cards that are out of place, so typing never reloads images. */
function renderCards(items: Item[]) {
  const focused = results.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
  const fresh: { item: Item; load(): void }[] = [];
  items.forEach((item, index) => {
    let li = cards.get(item);
    // A card whose image failed is built again when it comes back into the results.
    if (!li || (li.dataset.failed && !li.isConnected)) {
      const card = createCard(item);
      cards.set(item, (li = card.li));
      fresh.push({ item, load: card.load });
    }
    if (results.children[index] !== li) results.insertBefore(li, results.children[index] ?? null);
  });
  while (results.children.length > items.length) results.lastElementChild!.remove();
  if (focused && document.activeElement !== focused) cardButton(focused.dataset.id)?.focus({ preventScroll: true });
  if (fresh.length) void signAhead(fresh.map((f) => f.item)).then(() => fresh.forEach((f) => f.load()));
}

const cardButton = (id: string | undefined) =>
  [...results.querySelectorAll<HTMLButtonElement>('.card-btn')].find((b) => b.dataset.id === id);

/** `typing` delays the announced count until the words stop changing. */
function renderResults(typing = false) {
  const { items, collections, status } = store.state;
  if (status !== 'ready') return;
  matches = filterItems(items, collections, {
    quickFilter: 'all',
    collectionId: null,
    selectedTags: [],
    searchQuery: query,
    find,
  });
  const active = activeFilters(find).length;
  const counting = Boolean(query.trim()) || active > 0;

  renderCards(matches.slice(0, limit));
  $('resultsSection').hidden = matches.length === 0;
  moreBtn.hidden = matches.length <= limit;

  $('countRow').hidden = items.length === 0;
  const text = countText(matches.length, items.length, counting);
  const best = parseSearch(query).terms.length > 0 && matches.length > 1;
  const showCount = () => {
    if (count.textContent !== text) count.textContent = text;
    $('bestMatch').hidden = !best;
  };
  window.clearTimeout(countTimer);
  if (typing) countTimer = window.setTimeout(showCount, COUNT_SETTLE_MS);
  else showCount();

  if (items.length === 0) {
    showState('Nothing saved yet.', 'Save a page and it shows up here.');
  } else if (matches.length === 0) {
    showState('No matching references', relaxHint(find, Boolean(query.trim())), {
      label: 'Clear filters',
      className: 'btn-secondary',
      run: () => {
        clearAll();
        searchInput.focus();
      },
    });
  } else hideState();

  if (webApp) libraryLink.href = libraryHref(webApp, { find, q: query });
}

function clearAll() {
  find = NO_FIND_CRITERIA;
  setQuery('');
  searchInput.value = '';
}

function setQuery(value: string, typing = false) {
  window.clearTimeout(typingTimer);
  query = value;
  limit = BATCH_SIZE;
  $('clearSearchBtn').hidden = !value;
  renderFilterState();
  renderResults(typing);
}

function setFind(next: FindCriteria) {
  find = next;
  limit = BATCH_SIZE;
  renderFilterState();
  renderResults();
}

// ---- Filters ----

function setFiltersOpen(open: boolean) {
  filtersBtn.setAttribute('aria-expanded', String(open));
  filterPanel.hidden = !open;
  renderFilterState();
}

function chip(key: string, label: string): HTMLButtonElement {
  const button = el('button', 'toggle', label);
  button.type = 'button';
  button.dataset.key = key;
  return button;
}

function swatch(color: keyof typeof SWATCHES): HTMLButtonElement {
  const { name, hex, check } = SWATCHES[color];
  const button = el('button', 'swatch');
  button.type = 'button';
  button.dataset.key = `color:${color}`;
  button.setAttribute('aria-label', name);
  button.title = name;
  const fill = el('span');
  fill.style.backgroundColor = hex;
  fill.style.color = check;
  button.append(fill);
  return button;
}

function group(id: string, label: string, buttons: HTMLButtonElement[]): HTMLElement[] {
  if (!buttons.length) return [];
  const node = el('div');
  node.setAttribute('role', 'group');
  node.setAttribute('aria-labelledby', id);
  const heading = el('p', 'group-label', label);
  heading.id = id;
  const values = el('div', 'group-values');
  values.append(...buttons);
  node.append(heading, values);
  return [node];
}

/** The offered values: those in the library, plus any selected one so it can be turned off. */
function renderFilterGroups(facets: Facets) {
  const patterns = PATTERNS.filter((p) => facets.patterns.includes(p.id) || find.patterns.includes(p.id));
  const platforms = PLATFORMS.filter((p) => facets.platforms.includes(p.id) || find.platform === p.id);
  const colors = COLOR_FAMILIES.filter((c) => facets.colors.includes(c) || find.colors.includes(c));
  $('filters').hidden = !patterns.length && !platforms.length && !colors.length;
  const values = [...patterns.map((p) => p.id), ...platforms.map((p) => p.id), ...colors].join();
  // Rebuilt only when the choices change, so a focused toggle stays put.
  if (filterPanel.dataset.values === values) return;
  const focused = filterPanel.contains(document.activeElement) ? (document.activeElement as HTMLElement).dataset.key : undefined;
  filterPanel.dataset.values = values;
  filterPanel.replaceChildren(
    ...group('patternLabel', 'Pattern', patterns.map((p) => chip(`pattern:${p.id}`, p.label))),
    ...group('platformLabel', 'Platform', platforms.map((p) => chip(`platform:${p.id}`, p.label))),
    ...group('colorLabel', 'Colour', colors.map(swatch)),
  );
  if (focused) (filterPanel.querySelector<HTMLElement>(`[data-key="${focused}"]`) ?? filtersBtn).focus();
}

let facetsFor: { items: Item[]; facets: Facets } | null = null;

function renderFilterState() {
  const { items } = store.state;
  if (facetsFor?.items !== items) facetsFor = { items, facets: availableFacets(items) };
  renderFilterGroups(facetsFor.facets);

  const active = activeFilters(find);
  const keys = new Set(active.map((f) => f.key));
  for (const button of filterPanel.querySelectorAll('button')) {
    button.setAttribute('aria-pressed', String(keys.has(button.dataset.key!)));
  }
  filtersBtn.textContent = active.length ? `Filters, ${active.length} active` : 'Filters';
  resetBtn.hidden = active.length === 0;

  activeList.hidden = !filterPanel.hidden || active.length === 0;
  activeList.replaceChildren(
    ...active.map((f, index) => {
      const button = el('button', 'removable');
      button.type = 'button';
      button.setAttribute('aria-label', `Remove ${f.label} filter`);
      if (f.color) {
        const dot = el('span', 'dot');
        dot.style.backgroundColor = SWATCHES[f.color].hex;
        button.append(dot);
      }
      button.append(f.label);
      button.addEventListener('click', () => {
        setFind(f.without);
        // The chip is gone: stay in the list, or go back to the Filters button.
        const rest = activeList.querySelectorAll('button');
        (rest[Math.min(index, rest.length - 1)] ?? filtersBtn).focus();
      });
      const li = el('li');
      li.append(button);
      return li;
    }),
  );
}

// ---- Detail ----

function renderDetail(item: Item) {
  const parts: HTMLElement[] = [];
  if (imageSource(item)) {
    const img = el('img', 'detail-image');
    img.alt = '';
    parts.push(img);
    void loadImage(img, item, () => img.remove());
  }
  const title = el('h2', '', itemTitle(item));
  title.id = 'detailTitle';
  parts.push(title);
  if (item.note?.trim()) parts.push(el('p', 'detail-note', item.note));
  if (item.description?.trim()) parts.push(el('p', 'detail-description muted', item.description));

  const facts = el('dl');
  for (const [label, value] of itemFacts(item, store.state.collections)) facts.append(el('dt', '', label), el('dd', '', value));
  if (facts.childElementCount) parts.push(facts);

  const links: [string, string | null, string][] = [
    ['Open original', originalHref(item.url), 'btn-primary'],
    ['Open in library', webApp && itemHref(webApp, item.id), 'btn-secondary'],
  ];
  const actions = el('div', 'detail-actions');
  for (const [label, href, className] of links) {
    if (!href) continue;
    const link = el('a', `btn ${className}`, label);
    link.href = href;
    link.target = '_blank';
    link.rel = 'noreferrer';
    actions.append(link);
  }
  if (actions.childElementCount) parts.push(actions);
  $('detailBody').replaceChildren(...parts);
}

function openDetail(item: Item) {
  detail = { item, scrollY: window.scrollY };
  renderDetail(item);
  listView.hidden = true;
  detailView.hidden = false;
  window.scrollTo(0, 0);
  $('backBtn').focus();
}

function closeDetail() {
  if (!detail) return;
  const { item, scrollY } = detail;
  detail = null;
  detailView.hidden = true;
  listView.hidden = false;
  $('detailBody').replaceChildren();
  window.scrollTo(0, scrollY);
  (cardButton(item.id) ?? searchInput).focus({ preventScroll: true });
}

// ---- Screens ----

function showState(title: string, text: string, action?: { label: string; className: string; run(): void }) {
  $('stateTitle').textContent = title;
  $('stateText').textContent = text;
  stateBtn.hidden = !action;
  if (action) {
    stateBtn.textContent = action.label;
    stateBtn.className = `btn ${action.className}`;
    stateBtn.onclick = action.run;
  }
  $('stateView').hidden = false;
  // With results, the count line already says what happened.
  if ($('countRow').hidden) announce(`${title} ${text}`);
}

function hideState() {
  $('stateView').hidden = true;
  announce('');
}

function render(state: PanelState) {
  const { status } = state;
  if (status === 'loading') main.setAttribute('aria-busy', 'true');
  else main.removeAttribute('aria-busy');
  const searchable = status === 'loading' || status === 'ready';
  $('search').hidden = !searchable;
  $('loading').hidden = status !== 'loading';
  $('refreshNotice').hidden = !state.refreshFailed;
  if (state.refreshFailed) announce('Couldn’t refresh. Showing what was loaded earlier.');

  if (status !== 'ready') {
    for (const id of ['filters', 'countRow', 'resultsSection']) $(id).hidden = true;
    detail = null;
    detailView.hidden = true;
    listView.hidden = false;
    if (webApp) libraryLink.href = libraryHref(webApp, { find, q: query });
  }
  if (status === 'loading') return hideState();
  if (status === 'signed-out') {
    return showState('Welcome to Strato', 'Sign in to find your references.', { label: 'Sign in', className: 'btn-primary btn-lg', run: openOptions });
  }
  if (status === 'error') {
    const text = navigator.onLine ? state.error : 'You’re offline. Check your connection and try again.';
    return showState('Couldn’t load your references', text, { label: 'Try again', className: 'btn-primary', run: retry });
  }

  renderFilterState();
  renderResults();
  if (!detail) return;
  const next = state.items.find((i) => i.id === detail!.item.id);
  if (!next) return closeDetail();
  if (next !== detail.item) {
    const hadFocus = $('detailBody').contains(document.activeElement);
    detail.item = next;
    renderDetail(next);
    if (hadFocus) $('backBtn').focus();
  }
}

/** The button that was pressed goes away, so focus moves to the search field. */
function retry() {
  void store.refresh();
  searchInput.focus();
}

function showNotConfigured() {
  main.removeAttribute('aria-busy');
  $('search').hidden = true;
  $('loading').hidden = true;
  showState('Strato isn’t configured', 'This build has no Supabase project, so it can’t sign in or load your library.');
}

// ---- Events ----

searchInput.addEventListener('input', () => {
  window.clearTimeout(typingTimer);
  $('clearSearchBtn').hidden = !searchInput.value;
  typingTimer = window.setTimeout(() => setQuery(searchInput.value, true), TYPING_DELAY_MS);
});
$('clearSearchBtn').addEventListener('click', () => {
  searchInput.value = '';
  setQuery('');
  searchInput.focus();
});
filtersBtn.addEventListener('click', () => setFiltersOpen(filterPanel.hidden));
filterPanel.addEventListener('click', (event) => {
  const key = (event.target as HTMLElement).closest('button')?.dataset.key;
  if (key) setFind(toggleFilter(find, key));
});
resetBtn.addEventListener('click', () => {
  setFind(NO_FIND_CRITERIA);
  filtersBtn.focus();
});
moreBtn.addEventListener('click', () => {
  const firstNew = limit;
  limit += BATCH_SIZE;
  renderResults();
  results.children[firstNew]?.querySelector('button')?.focus();
});
$('backBtn').addEventListener('click', closeDetail);
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && detail) {
    event.preventDefault();
    closeDetail();
  }
});
$('refreshBtn').addEventListener('click', retry);

document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && configured) void store.becameVisible();
});
window.addEventListener('online', () => {
  if (store.state.status === 'error' || store.state.refreshFailed) void store.refresh();
});
browser.storage.onChanged.addListener((changes, area) => {
  if (area !== 'local') return;
  const config = changes[STORAGE_KEYS.CONFIG];
  if (config) applyTheme((config.newValue as Config | undefined)?.theme);
  if (!configured) return;
  const session = changes[SESSION_KEY];
  if (session) void store.setUser(sessionUserId(session.newValue));
  if (changes[STORAGE_KEYS.LIBRARY_CHANGED]) void store.libraryChanged(document.visibilityState === 'visible');
});

async function init() {
  if (webApp) {
    libraryLink.href = webApp;
    libraryLink.hidden = false;
  }
  searchInput.focus();
  const res = await withTimeout(send<StateResponse>({ type: 'GET_STATE' }));
  if (res.ok) {
    const state = res as StateResponse;
    applyTheme(state.config.theme);
    configured = state.configured;
    if (!configured) return showNotConfigured();
  }
  // If the state could not be read, loading the library reports the problem and offers a retry.
  const stored = await browser.storage.local.get(SESSION_KEY);
  await store.start(sessionUserId(stored[SESSION_KEY]));
}

void init();
