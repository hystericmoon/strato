/** What the detail dialog writes to `patterns` and `platform`. Guesses stay unsaved until the user saves. */
import { NO_PLATFORM, itemPatterns, itemPlatform, type Item, type PatternId, type PlatformId } from '@strato/shared';

export interface FindDraft {
  patterns: PatternId[];
  platform: PlatformId | null;
}

export function initialFindDraft(item: Item): FindDraft {
  return { patterns: itemPatterns(item).value, platform: itemPlatform(item).value };
}

export function findDraftChanges(item: Item, draft: FindDraft): { patterns: boolean; platform: boolean } {
  const initial = initialFindDraft(item);
  return {
    patterns:
      draft.patterns.length !== initial.patterns.length ||
      draft.patterns.some((p) => !initial.patterns.includes(p)),
    platform: draft.platform !== initial.platform,
  };
}

/** True while the group still shows an untouched, non-empty guess. */
export function showsSuggestion(item: Item, draft: FindDraft): { patterns: boolean; platform: boolean } {
  const changed = findDraftChanges(item, draft);
  const patterns = itemPatterns(item);
  const platform = itemPlatform(item);
  return {
    patterns: patterns.guessed && patterns.value.length > 0 && !changed.patterns,
    platform: platform.guessed && platform.value !== null && !changed.platform,
  };
}

/** The columns to write on save: a group the user changed, or a suggestion they saw and kept. */
export function findPatch(item: Item, draft: FindDraft): { patterns?: PatternId[]; platform?: PlatformId | typeof NO_PLATFORM } {
  const changed = findDraftChanges(item, draft);
  const suggested = showsSuggestion(item, draft);
  return {
    ...(changed.patterns || suggested.patterns ? { patterns: draft.patterns } : {}),
    ...(changed.platform || suggested.platform ? { platform: draft.platform ?? NO_PLATFORM } : {}),
  };
}
