import { COLOR_FAMILIES, type ColorFamily } from './colors.ts';
import type { Item } from './models.ts';

/** UI patterns a reference can show, in filter order. `words` drive the guess and search. */
export const PATTERNS = [
  { id: 'onboarding', label: 'Onboarding', words: ['onboarding', 'welcome screen', 'walkthrough', 'getting started', 'product tour'] },
  { id: 'sign-in', label: 'Sign in', words: ['sign in', 'signin', 'sign up', 'signup', 'login', 'log in', 'authentication', 'password'] },
  { id: 'landing', label: 'Landing page', words: ['landing page', 'landing', 'homepage', 'hero section'] },
  { id: 'dashboard', label: 'Dashboard', words: ['dashboard', 'analytics', 'admin panel', 'kpi'] },
  { id: 'table', label: 'Table', words: ['table', 'data grid', 'datagrid', 'spreadsheet'] },
  { id: 'form', label: 'Form', words: ['form', 'input field', 'survey', 'questionnaire'] },
  { id: 'search', label: 'Search and filter', words: ['search results', 'search bar', 'autocomplete', 'faceted', 'filters'] },
  { id: 'navigation', label: 'Navigation', words: ['navigation', 'navbar', 'sidebar', 'tab bar', 'menu', 'breadcrumb'] },
  { id: 'settings', label: 'Settings', words: ['settings', 'preferences', 'account page'] },
  { id: 'pricing', label: 'Pricing', words: ['pricing', 'plans', 'paywall', 'subscription'] },
  { id: 'checkout', label: 'Checkout', words: ['checkout', 'cart', 'payment', 'order summary'] },
  { id: 'empty-state', label: 'Empty state', words: ['empty state', 'zero state', 'no results', '404'] },
] as const;
export type PatternId = (typeof PATTERNS)[number]['id'];
/** Same limit as the check on `items.patterns`. */
export const MAX_PATTERNS = 5;

export const PLATFORMS = [
  { id: 'mobile', label: 'Mobile', words: ['mobile', 'phone', 'ios', 'iphone', 'android', 'app store'] },
  { id: 'web', label: 'Web', words: ['web app', 'website', 'desktop', 'browser'] },
] as const;
export type PlatformId = (typeof PLATFORMS)[number]['id'];
/** Stored when the user says it is neither. Null means nobody has said, so clients guess. */
export const NO_PLATFORM = 'none';

export interface FindCriteria {
  /** Any of these. */
  patterns: PatternId[];
  platform: PlatformId | null;
  /** Any of these. */
  colors: ColorFamily[];
}
export const NO_FIND_CRITERIA: FindCriteria = { patterns: [], platform: null, colors: [] };

/** Lower case, no accents, punctuation as single spaces, padded so ` word ` finds whole words. */
function normalize(text: string): string {
  return ` ${text.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim()} `;
}

/** Whole words, or their plural. */
const mentions = (text: string, words: readonly string[]) =>
  words.some((w) => text.includes(` ${w} `) || text.includes(` ${w}s `));

const ownWords = (item: Item) =>
  normalize([item.title, item.note ?? '', (item.tags ?? []).join(' '), item.url ?? ''].join(' '));

/** Remembers a result per item object, so items must be replaced rather than changed in place. */
function perItem<T>(compute: (item: Item) => T): (item: Item) => T {
  const cache = new WeakMap<Item, { value: T }>();
  return (item) => {
    let hit = cache.get(item);
    if (!hit) cache.set(item, (hit = { value: compute(item) }));
    return hit.value;
  };
}

export interface Facet<T> {
  value: T;
  /** True when nobody set it: show it as a suggestion, never as fact. */
  guessed: boolean;
}

/**
 * The patterns the user set, or a guess from the title, note, tags and URL. The page's own
 * description is left out: marketing copy names every feature. Guesses are never stored,
 * so better word lists improve old references too.
 */
export const itemPatterns = perItem((item): Facet<PatternId[]> => {
  if (item.patterns) {
    return { value: PATTERNS.map((p) => p.id).filter((id) => item.patterns!.includes(id)), guessed: false };
  }
  const text = ownWords(item);
  return { value: PATTERNS.filter((p) => mentions(text, p.words)).map((p) => p.id).slice(0, MAX_PATTERNS), guessed: true };
});

export const itemPlatform = perItem((item): Facet<PlatformId | null> => {
  if (item.platform) {
    return { value: PLATFORMS.find((p) => p.id === item.platform)?.id ?? null, guessed: false };
  }
  if (item.type === 'note') return { value: null, guessed: true };
  const text = ownWords(item);
  const found = PLATFORMS.filter((p) => mentions(text, p.words));
  if (found.length === 1) return { value: found[0].id, guessed: true };
  // An image saved on the phone is almost always a phone screenshot.
  const phoneShot = found.length === 0 && item.type === 'image' && item.source === 'android';
  return { value: phoneShot ? 'mobile' : null, guessed: true };
});

export function itemColors(item: Item): ColorFamily[] {
  return COLOR_FAMILIES.filter((c) => item.colors?.includes(c));
}

export function matchesFind(item: Item, find: FindCriteria): boolean {
  if (find.patterns.length && !itemPatterns(item).value.some((p) => find.patterns.includes(p))) return false;
  if (find.platform && itemPlatform(item).value !== find.platform) return false;
  if (find.colors.length && !itemColors(item).some((c) => find.colors.includes(c))) return false;
  return true;
}

/** Words that carry no meaning in "that calm onboarding with a progress indicator". */
const STOP_WORDS = new Set(
  ('a an and the that this those these with without of for from in on at to by or is it its was were be i me my ' +
    'you your some something thing where which who what when like one ones page site app screen design saw had has have').split(' ')
);

const stem = (word: string) => (word.length > 4 ? word.replace(/(ings?|ed|es|s)$/, '') : word);

export interface SearchQuery {
  terms: string[];
  /** Words typed as #tag: the reference must have the tag. */
  tags: string[];
}

export function parseSearch(raw: string): SearchQuery {
  const tags: string[] = [];
  const rest = raw.replace(/(^|\s)#([^\s#,]+)/g, (_, gap: string, tag: string) => {
    tags.push(tag.toLowerCase());
    return gap;
  });
  const all = [...new Set(normalize(rest).split(' ').filter(Boolean))];
  const meaningful = all.filter((w) => !STOP_WORDS.has(w));
  // "this one" is all stop words; searching for them beats ignoring the query.
  return { terms: meaningful.length ? meaningful : all, tags };
}

/** The item's text as search reads it, with how much a match there is worth. */
const searchFields = perItem((item): [text: string, value: number][] => {
  const patterns = itemPatterns(item).value;
  const platform = itemPlatform(item).value;
  const labels = [
    ...PATTERNS.filter((p) => patterns.includes(p.id)).map((p) => p.label),
    ...PLATFORMS.filter((p) => p.id === platform).map((p) => p.label),
    ...itemColors(item),
  ].join(' ');
  return [
    [normalize(item.note ?? ''), 5],
    [normalize(item.title), 4],
    [normalize((item.tags ?? []).join(' ')), 4],
    [normalize(labels), 3],
    [normalize(item.url ?? ''), 2],
    [normalize(item.description ?? ''), 2],
  ];
});

/**
 * How well an item fits the words, or 0 for no match. One or two words must all appear.
 * Of a longer description half is enough, because people misremember details. More matching words always beat better places.
 */
export function searchScore(item: Item, query: SearchQuery): number {
  const itemTags = (item.tags ?? []).map((t) => t.toLowerCase());
  if (!query.tags.every((tag) => itemTags.some((t) => t === tag || t.startsWith(tag)))) return 0;
  if (query.terms.length === 0) return 1;

  const fields = searchFields(item);

  let matched = 0;
  let weight = 0;
  for (const term of query.terms) {
    let best = 0;
    for (const [text, value] of fields) {
      if (text.includes(` ${term} `)) best = Math.max(best, value);
      else if (text.includes(` ${stem(term)}`)) best = Math.max(best, value * 0.8);
      else if (term.length >= 3 && text.includes(term)) best = Math.max(best, value * 0.4);
    }
    if (best > 0) matched += 1;
    weight += best;
  }
  const count = query.terms.length;
  if (matched < (count <= 2 ? count : Math.ceil(count / 2))) return 0;
  return matched * 100 + weight / count;
}

/** The colour each family is shown as. Data, not theme: the same in light and dark. */
export const SWATCHES: Record<ColorFamily, { name: string; hex: string; check: string }> = {
  red: { name: 'Red', hex: '#dc2626', check: '#ffffff' },
  orange: { name: 'Orange', hex: '#c2410c', check: '#ffffff' },
  yellow: { name: 'Yellow', hex: '#d9a21b', check: '#18181b' },
  green: { name: 'Green', hex: '#15803d', check: '#ffffff' },
  teal: { name: 'Teal', hex: '#0f766e', check: '#ffffff' },
  blue: { name: 'Blue', hex: '#1d4ed8', check: '#ffffff' },
  violet: { name: 'Violet', hex: '#6d28d9', check: '#ffffff' },
  pink: { name: 'Pink', hex: '#be185d', check: '#ffffff' },
  black: { name: 'Black', hex: '#18181b', check: '#ffffff' },
  white: { name: 'White', hex: '#f4f4f5', check: '#18181b' },
};

export interface Facets {
  patterns: PatternId[];
  platforms: PlatformId[];
  colors: ColorFamily[];
}

/** The filter values that occur in these items, in vocabulary order. */
export function availableFacets(items: Item[]): Facets {
  const patterns = new Set<string>();
  const platforms = new Set<string>();
  const colors = new Set<string>();
  for (const item of items) {
    for (const p of itemPatterns(item).value) patterns.add(p);
    const platform = itemPlatform(item).value;
    if (platform) platforms.add(platform);
    for (const c of itemColors(item)) colors.add(c);
  }
  return {
    patterns: PATTERNS.map((p) => p.id).filter((id) => patterns.has(id)),
    platforms: PLATFORMS.map((p) => p.id).filter((id) => platforms.has(id)),
    colors: COLOR_FAMILIES.filter((c) => colors.has(c)),
  };
}
