import { matchesFind, NO_FIND_CRITERIA, parseSearch, searchScore, type FindCriteria } from './find.ts';
import type { Collection, Item } from './models.ts';

export type QuickFilter = 'all' | 'favorites' | 'unsorted';

export interface CollectionNode extends Collection {
  children: CollectionNode[];
  directCount: number;
  totalCount: number;
  depth: number;
}

export interface TagStat {
  tag: string;
  count: number;
}

export interface FilterCriteria {
  quickFilter: QuickFilter | null;
  collectionId: string | null;
  selectedTags: string[];
  searchQuery: string;
  find?: FindCriteria;
}

export interface QuickCounts {
  all: number;
  favorites: number;
  unsorted: number;
}

/**
 * Computes direct item counts per collection_id for active (non-deleted) items.
 */
export function computeCollectionCounts(items: Item[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.deleted_at) continue;
    if (item.collection_id) {
      counts.set(item.collection_id, (counts.get(item.collection_id) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Builds a nested tree of collections with direct and descendant-inclusive item counts.
 */
export function buildCollectionTree(
  collections: Collection[],
  items: Item[]
): CollectionNode[] {
  const directCounts = computeCollectionCounts(items);
  const byId = new Map<string, CollectionNode>();

  for (const col of collections) {
    if (col.deleted_at) continue;
    byId.set(col.id, {
      ...col,
      children: [],
      directCount: directCounts.get(col.id) ?? 0,
      totalCount: directCounts.get(col.id) ?? 0,
      depth: 0,
    });
  }

  const roots: CollectionNode[] = [];
  for (const node of byId.values()) {
    if (node.parent_id && node.parent_id !== node.id && byId.has(node.parent_id)) {
      byId.get(node.parent_id)!.children.push(node);
    } else {
      roots.push(node);
    }
  }

  const sortAndMeasure = (
    nodes: CollectionNode[],
    depth: number,
    visited: Set<string>
  ): number => {
    nodes.sort((a, b) => a.name.localeCompare(b.name));
    let sum = 0;
    for (const node of nodes) {
      if (visited.has(node.id)) continue;
      visited.add(node.id);
      node.depth = depth;
      const childrenTotal = sortAndMeasure(node.children, depth + 1, visited);
      node.totalCount = node.directCount + childrenTotal;
      sum += node.totalCount;
    }
    return sum;
  };

  sortAndMeasure(roots, 0, new Set<string>());
  return roots;
}

/**
 * Returns the target collection ID plus all descendant collection IDs.
 */
export function getDescendantIds(
  collections: Collection[],
  rootId: string
): Set<string> {
  const result = new Set<string>([rootId]);
  let added = true;
  while (added) {
    added = false;
    for (const col of collections) {
      if (col.deleted_at) continue;
      if (col.parent_id && result.has(col.parent_id) && !result.has(col.id)) {
        result.add(col.id);
        added = true;
      }
    }
  }
  return result;
}

/**
 * Computes item counts for all, favorites and Inbox (`unsorted`) quick filters.
 */
export function computeQuickCounts(items: Item[]): QuickCounts {
  let all = 0;
  let favorites = 0;
  let unsorted = 0;

  for (const item of items) {
    if (item.deleted_at) continue;
    all += 1;
    if (item.is_favorite) favorites += 1;
    if (!item.collection_id) unsorted += 1;
  }

  return { all, favorites, unsorted };
}

/**
 * Computes sorted tag statistics across active items.
 */
export function computeTagStats(items: Item[]): TagStat[] {
  const counts = new Map<string, number>();
  for (const item of items) {
    if (item.deleted_at) continue;
    for (const rawTag of item.tags ?? []) {
      const tag = rawTag.trim().toLowerCase();
      if (!tag) continue;
      counts.set(tag, (counts.get(tag) ?? 0) + 1);
    }
  }

  return Array.from(counts.entries())
    .map(([tag, count]) => ({ tag, count }))
    .sort((a, b) => {
      if (b.count !== a.count) return b.count - a.count;
      return a.tag.localeCompare(b.tag);
    });
}

/**
 * Filters active items by quick filter / collection (including sub-collections),
 * selected tag chips (AND semantics), pattern / platform / colour, and search. Newest first,
 * or best match first when there is a query.
 */
export function filterItems(
  items: Item[],
  collections: Collection[],
  criteria: FilterCriteria
): Item[] {
  const allowedCollections = criteria.collectionId
    ? getDescendantIds(collections, criteria.collectionId)
    : null;

  const query = parseSearch(criteria.searchQuery);
  const searching = query.terms.length > 0 || query.tags.length > 0;
  const find = criteria.find ?? NO_FIND_CRITERIA;
  const scores = new Map<string, number>();
  const normalizedTags = criteria.selectedTags.map((t) => t.trim().toLowerCase()).filter(Boolean);

  return items
    .filter((item) => {
      if (item.deleted_at) return false;

      if (allowedCollections) {
        if (!item.collection_id || !allowedCollections.has(item.collection_id)) {
          return false;
        }
      } else if (criteria.quickFilter === 'favorites') {
        if (!item.is_favorite) return false;
      } else if (criteria.quickFilter === 'unsorted') {
        if (item.collection_id !== null) return false;
      }

      if (normalizedTags.length > 0) {
        const itemTags = new Set((item.tags ?? []).map((t) => t.trim().toLowerCase()));
        for (const requiredTag of normalizedTags) {
          if (!itemTags.has(requiredTag)) return false;
        }
      }

      if (!matchesFind(item, find)) return false;

      if (searching) {
        const score = searchScore(item, query);
        if (score === 0) return false;
        scores.set(item.id, score);
      }

      return true;
    })
    .sort(
      (a, b) =>
        (scores.get(b.id) ?? 0) - (scores.get(a.id) ?? 0) ||
        new Date(b.created_at).getTime() - new Date(a.created_at).getTime()
    );
}

/**
 * Parses a comma-separated tag input into a unique lowercase tag array.
 */
export function parseTagsInput(raw: string): string[] {
  const seen = new Set<string>();
  const result: string[] = [];
  for (const part of raw.split(',')) {
    const cleaned = part.trim().replace(/^#+/, '').toLowerCase();
    if (cleaned && !seen.has(cleaned)) {
      seen.add(cleaned);
      result.push(cleaned);
    }
  }
  return result;
}
