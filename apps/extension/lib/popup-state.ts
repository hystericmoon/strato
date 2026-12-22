import { SAVE_COPY } from '@strato/shared';
import type { CachedCollection } from './storage';

export type PopupView = 'not-configured' | 'signed-out' | 'unsupported-page' | 'ready' | 'load-error';

export interface PopupInputs {
  /** null when the background state could not be loaded. */
  state: { configured: boolean; signedIn: boolean } | null;
  /** URL of the active tab, if the browser exposed one. */
  tabUrl: string | undefined;
}

/** Only plain web pages can be saved; chrome://, extension pages, about:, file: etc. cannot. */
export function isSavableUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Decides which popup screen to show. Order matters: a build without Supabase can never
 * sign in, and a signed-out user must not be offered a form they cannot submit.
 */
export function selectPopupView({ state, tabUrl }: PopupInputs): PopupView {
  if (!state) return 'load-error';
  if (!state.configured) return 'not-configured';
  if (!state.signedIn) return 'signed-out';
  return isSavableUrl(tabUrl) ? 'ready' : 'unsupported-page';
}

export const MAX_RECENT_COLLECTIONS = 3;
/** A Recent group only earns its space once the full list is longer than this. */
const RECENT_GROUP_THRESHOLD = 5;

export interface CollectionOption {
  /** '' = Inbox. */
  value: string;
  label: string;
}

export interface CollectionGroup {
  /** null = plain options, no optgroup. */
  label: 'Recent' | 'All collections' | null;
  options: CollectionOption[];
}

export function addRecentCollection(recent: string[], id: string | null): string[] {
  if (!id) return recent;
  return [id, ...recent.filter((r) => r !== id)].slice(0, MAX_RECENT_COLLECTIONS);
}

/** Existing order, except that children follow their parent and are labelled "Parent / Child". */
function flattenCollections(collections: CachedCollection[]): CollectionOption[] {
  const ids = new Set(collections.map((c) => c.id));
  const children = new Map<string, CachedCollection[]>();
  const roots: CachedCollection[] = [];
  for (const col of collections) {
    if (col.parent_id && ids.has(col.parent_id)) children.set(col.parent_id, [...(children.get(col.parent_id) ?? []), col]);
    else roots.push(col);
  }
  const out: CollectionOption[] = [];
  const seen = new Set<string>();
  const visit = (col: CachedCollection, prefix: string) => {
    if (seen.has(col.id)) return;
    seen.add(col.id);
    const label = prefix + col.name;
    out.push({ value: col.id, label });
    for (const child of children.get(col.id) ?? []) visit(child, `${label} / `);
  };
  for (const col of roots) visit(col, '');
  // Members of a parent cycle are unreachable from a root; list them rather than lose them.
  for (const col of collections) visit(col, '');
  return out;
}

/** Grouping and order of the popup's collection picker, plus which value starts selected. */
export function buildCollectionPicker(
  collections: CachedCollection[],
  recentIds: string[],
  preferredId: string | null,
): { groups: CollectionGroup[]; selected: string } {
  const all = flattenCollections(collections);
  const byId = new Map(all.map((o) => [o.value, o]));
  const options = [{ value: '', label: SAVE_COPY.inbox }, ...all];
  const recent =
    all.length > RECENT_GROUP_THRESHOLD
      ? recentIds.flatMap((id) => byId.get(id) ?? []).slice(0, MAX_RECENT_COLLECTIONS)
      : [];
  return {
    groups: recent.length
      ? [
          { label: 'Recent', options: recent },
          { label: 'All collections', options },
        ]
      : [{ label: null, options }],
    selected: preferredId && byId.has(preferredId) ? preferredId : '',
  };
}
