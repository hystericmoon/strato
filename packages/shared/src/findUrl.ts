/** The library filters in the address: `?pattern=a,b&platform=mobile&color=teal&q=...`. */
import { COLOR_FAMILIES } from './colors.ts';
import { PATTERNS, PLATFORMS, type FindCriteria } from './find.ts';

export interface FindState {
  find: FindCriteria;
  q: string;
}

const MAX_QUERY_LENGTH = 200;

/** Known values only, once each, in vocabulary order. */
function pick<T extends string>(raw: string | null, vocabulary: readonly T[]): T[] {
  const asked = new Set((raw ?? '').split(','));
  return vocabulary.filter((value) => asked.has(value));
}

export function parseFindParams(search: string): FindState {
  const params = new URLSearchParams(search);
  return {
    find: {
      patterns: pick(params.get('pattern'), PATTERNS.map((p) => p.id)),
      platform: PLATFORMS.find((p) => p.id === params.get('platform'))?.id ?? null,
      colors: pick(params.get('color'), COLOR_FAMILIES),
    },
    q: (params.get('q') ?? '').slice(0, MAX_QUERY_LENGTH),
  };
}

/**
 * The same address with the filters written into it, as a path relative to the origin.
 * Empty filters leave no parameter; other parameters (`item`) are kept.
 */
export function withFindParams(href: string, { find, q }: FindState): string {
  const url = new URL(href);
  const set = (key: string, value: string) => {
    if (value) url.searchParams.set(key, value);
    else url.searchParams.delete(key);
  };
  set('pattern', find.patterns.join(','));
  set('platform', find.platform ?? '');
  set('color', find.colors.join(','));
  set('q', q.trim() ? q.slice(0, MAX_QUERY_LENGTH) : '');
  // Commas are legal in a query string and much easier to read.
  return `${url.pathname}${url.search.replace(/%2C/gi, ',')}${url.hash}`;
}
