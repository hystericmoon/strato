/**
 * The shared contract re-reads an item's words every time it needs a guess, several times
 * per item and keystroke. This remembers each guess on a copy of the item, so filtering
 * thousands of references stays fast. The copies are for filtering only: never show or
 * save them, they no longer say what the user actually set.
 */
import {
  COLOR_FAMILIES,
  PATTERNS,
  PLATFORMS,
  itemColors,
  itemPatterns,
  itemPlatform,
  type ColorFamily,
  type Item,
  type PatternId,
  type PlatformId,
} from '@strato/shared';

/** Stands for "guessed: neither", so it is not guessed again. Matches no platform. */
const NO_PLATFORM = 'none';

const cache = new WeakMap<Item, Item>();

export function withGuesses(item: Item): Item {
  let copy = cache.get(item);
  if (!copy) {
    copy = {
      ...item,
      patterns: item.patterns ?? itemPatterns(item).value,
      platform: item.platform ?? itemPlatform(item).value ?? NO_PLATFORM,
    };
    cache.set(item, copy);
  }
  return copy;
}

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
