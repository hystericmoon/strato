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
