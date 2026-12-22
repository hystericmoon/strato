/** State and wording of the Find side panel, kept apart from the DOM so it can be tested. */
import {
  NO_FIND_CRITERIA,
  PATTERNS,
  PLATFORMS,
  SAVE_COPY,
  SWATCHES,
  getDomain,
  isSafeDisplayUrl,
  itemPatterns,
  itemPlatform,
  withFindParams,
  type Collection,
  type ColorFamily,
  type FindCriteria,
  type FindState,
  type Item,
} from '@strato/shared';
import type { Failure, LibraryResponse } from './messages';
import { validateHttpUrl } from './util';

export const REFRESH_AFTER_MS = 60_000;
export const BATCH_SIZE = 60;
export const MESSAGE_TIMEOUT_MS = 30_000;

export type PanelStatus = 'loading' | 'signed-out' | 'ready' | 'error';

export interface PanelState {
  status: PanelStatus;
  userId: string | null;
  items: Item[];
  collections: Collection[];
  /** The last refresh failed; what is shown is older. */
  refreshFailed: boolean;
  error: string;
}

const empty = (status: PanelStatus): PanelState => ({
  status,
  userId: null,
  items: [],
  collections: [],
  refreshFailed: false,
  error: '',
});

/** Keeps the old object for unchanged rows, so search caches and rendered cards stay valid. */
export function mergeItems(previous: Item[], next: Item[]): Item[] {
  const byId = new Map(previous.map((item) => [item.id, item]));
  return next.map((item) => {
    const old = byId.get(item.id);
    return old && old.rev === item.rev ? old : item;
  });
}

export function createLibraryStore(deps: {
  load(): Promise<LibraryResponse | Failure>;
  onChange(state: PanelState, previous: PanelState): void;
  now?: () => number;
}) {
  const now = deps.now ?? Date.now;
  let state = empty('loading');
  /** Undefined until known. */
  let user: string | null | undefined;
  /** Bumped on every account change, so a late reply for the old one is dropped. */
  let generation = 0;
  let loadedAt = 0;
  let stale = false;
  let running: Promise<void> | null = null;
  let again = false;

  function set(next: PanelState) {
    const previous = state;
    state = next;
    deps.onChange(state, previous);
  }

  async function loadOnce(mine: number): Promise<void> {
    const result = await deps.load().catch((err: unknown): Failure => ({ ok: false, error: String(err) }));
    if (mine !== generation) return;
    if (result.ok) {
      const { userId, items, collections } = result;
      const kept = userId === state.userId ? state.items : [];
      user = userId;
      loadedAt = now();
      set({ ...empty('ready'), userId, items: mergeItems(kept, items), collections });
    } else if (result.reason === 'signed-out') {
      user = null;
      set(empty('signed-out'));
    } else if (state.status === 'ready') {
      set({ ...state, refreshFailed: true });
    } else {
      set({ ...empty('error'), error: result.error || result.reason || '' });
    }
  }

  function refresh(): Promise<void> {
    if (running) {
      // What is in flight may have been read before the change that asked for this.
      again = true;
      return running;
    }
    stale = false;
    if (state.status === 'error' || state.status === 'signed-out') set(empty('loading'));
    const mine = generation;
    const run: Promise<void> = loadOnce(mine).then(() => {
      if (running !== run) return;
      running = null;
      if (!again) return;
      again = false;
      return refresh();
    });
    running = run;
    return run;
  }

  return {
    get state() {
      return state;
    },
    refresh,
    /** The first load. `userId` is who storage says is signed in. */
    start(userId: string | null) {
      user = userId;
      return refresh();
    },
    /** Called whenever the stored session changes. A token refresh keeps the same user. */
    setUser(userId: string | null): Promise<void> {
      if (userId === user) return Promise.resolve();
      user = userId;
      generation += 1;
      running = null;
      again = false;
      set(empty(userId ? 'loading' : 'signed-out'));
      return userId ? refresh() : Promise.resolve();
    },
    libraryChanged(visible: boolean): Promise<void> {
      if (visible) return refresh();
      stale = true;
      return Promise.resolve();
    },
    becameVisible(): Promise<void> {
      const old = now() - loadedAt > REFRESH_AFTER_MS;
      return stale || old || state.refreshFailed ? refresh() : Promise.resolve();
    },
  };
}

export async function withTimeout<T>(promise: Promise<T>, ms = MESSAGE_TIMEOUT_MS): Promise<T | Failure> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<Failure>((resolve) => {
    timer = setTimeout(() => resolve({ ok: false, error: 'Strato took too long to answer.' }), ms);
  });
  try {
    // A service worker that stops mid-reply can resolve with nothing.
    return (await Promise.race([promise, timeout])) ?? { ok: false, error: 'Strato did not answer.' };
  } finally {
    clearTimeout(timer);
  }
}

/** The signed-in user in supabase-js's stored session, or null. */
export function sessionUserId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  try {
    return (JSON.parse(raw) as { user?: { id?: string } })?.user?.id ?? null;
  } catch {
    return null;
  }
}

const references = (n: number) => `${n} ${n === 1 ? 'reference' : 'references'}`;

export function countText(shown: number, total: number, counting: boolean): string {
  return counting ? `${shown} ${shown === 1 ? 'match' : 'matches'} in ${references(total)}` : references(total);
}

export interface ActiveFilter {
  key: string;
  label: string;
  color?: ColorFamily;
  without: FindCriteria;
}

export function activeFilters(find: FindCriteria): ActiveFilter[] {
  return [
    ...PATTERNS.filter((p) => find.patterns.includes(p.id)).map((p) => ({
      key: `pattern:${p.id}`,
      label: p.label as string,
      without: { ...find, patterns: find.patterns.filter((v) => v !== p.id) },
    })),
    ...PLATFORMS.filter((p) => find.platform === p.id).map((p) => ({
      key: `platform:${p.id}`,
      label: p.label as string,
      without: { ...find, platform: null },
    })),
    ...find.colors.map((color) => ({
      key: `color:${color}`,
      label: SWATCHES[color].name,
      color,
      without: { ...find, colors: find.colors.filter((v) => v !== color) },
    })),
  ];
}

/** The filters with one value turned on or off, kept in vocabulary order by the next serialisation. */
export function toggleFilter(find: FindCriteria, key: string): FindCriteria {
  const on = activeFilters(find).find((f) => f.key === key);
  if (on) return on.without;
  const [group, value] = key.split(':');
  if (group === 'platform') return { ...find, platform: value as FindCriteria['platform'] };
  if (group === 'pattern') return { ...find, patterns: [...find.patterns, value as FindCriteria['patterns'][number]] };
  return { ...find, colors: [...find.colors, value as ColorFamily] };
}

export const NO_STATE: FindState = { find: NO_FIND_CRITERIA, q: '' };

/** The no-results advice, worded as on the web. */
export function relaxHint(find: FindCriteria, hasQuery: boolean): string {
  const narrowedBy = [find.colors.length > 0 && 'colour', find.platform && 'platform', find.patterns.length > 0 && 'pattern'].filter(
    (name): name is string => Boolean(name),
  );
  const relax = [
    narrowedBy.length > 0 && `removing the ${new Intl.ListFormat('en', { type: 'disjunction' }).format(narrowedBy)} filter`,
    hasQuery && 'describing it in other words',
  ].filter(Boolean);
  return relax.length ? `Try ${relax.join(', or ')}.` : 'Try clearing your filters.';
}

/** The web library showing the same search. */
export function libraryHref(webApp: string, state: FindState): string {
  return new URL(withFindParams(`${webApp}/`, state), webApp).href;
}

export const itemHref = (webApp: string, id: string) => `${webApp}/?item=${encodeURIComponent(id)}`;

/** Only web addresses are ever opened. */
export const originalHref = (url: string | null): string | null => (isSafeDisplayUrl(url) ? validateHttpUrl(url) : null);

export type ImageSource = { path: string } | { url: string } | null;

export function imageSource(item: Item): ImageSource {
  if (item.media_path) return { path: item.media_path };
  if (item.type !== 'note' && item.image_url && isSafeDisplayUrl(item.image_url)) return { url: item.image_url };
  return null;
}

export const itemTitle = (item: Item) => item.title.trim() || getDomain(item.url) || 'Untitled';

/** What stands in for a missing image. */
export function tileText(item: Item): string {
  if (item.type === 'note') return (item.description || item.note || item.title).slice(0, 200);
  return getDomain(item.url) || itemTitle(item);
}

/** Detail facts. Guessed patterns and platform are left out: only what someone set is stated. */
export function itemFacts(item: Item, collections: Collection[]): [label: string, value: string][] {
  const collection = item.collection_id ? collections.find((c) => c.id === item.collection_id)?.name : SAVE_COPY.inbox;
  const patterns = itemPatterns(item);
  const platform = itemPlatform(item);
  const facts: [string, string | undefined][] = [
    [SAVE_COPY.collection, collection],
    [SAVE_COPY.tags, (item.tags ?? []).join(', ')],
    ['Pattern', patterns.guessed ? '' : PATTERNS.filter((p) => patterns.value.includes(p.id)).map((p) => p.label).join(', ')],
    ['Platform', platform.guessed ? '' : PLATFORMS.find((p) => p.id === platform.value)?.label],
  ];
  return facts.filter((fact): fact is [string, string] => Boolean(fact[1]));
}
