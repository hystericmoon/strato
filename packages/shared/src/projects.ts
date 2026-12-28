import type { Item, Project, ProjectItem } from './models.ts';

/** The lanes of a project board, in order. Same ids as the check on `project_items.verdict`. */
export const VERDICTS = [
  { id: 'steal', label: 'Steal this', hint: 'Use it as it is' },
  { id: 'learn', label: 'Learn from', hint: 'Take the idea, not the look' },
  { id: 'avoid', label: 'Avoid', hint: 'Know why it fails' },
] as const;
export type VerdictId = (typeof VERDICTS)[number]['id'];

/** Same limits as the checks on `projects`. */
export const PROJECT_NAME_MAX_LENGTH = 120;
export const PROJECT_QUESTION_MAX_LENGTH = 300;

/** Side by side stays readable up to this many. */
export const MIN_COMPARE = 2;
export const MAX_COMPARE = 4;

export interface BoardEntry {
  link: ProjectItem;
  item: Item;
}

export interface BoardLane {
  id: VerdictId;
  label: string;
  hint: string;
  entries: BoardEntry[];
}

const byPosition = (a: BoardEntry, b: BoardEntry) =>
  a.link.position - b.link.position || a.link.id.localeCompare(b.link.id);

/** Always all three lanes. A link whose item is not in `items` (deleted) is left out. */
export function buildBoard(projectId: string, links: ProjectItem[], items: Item[]): BoardLane[] {
  const itemsById = new Map(items.map((item) => [item.id, item]));
  const entries = links.flatMap((link) => {
    const item = itemsById.get(link.item_id);
    return link.project_id === projectId && !link.deleted_at && item ? [{ link, item }] : [];
  });
  return VERDICTS.map((verdict) => ({
    ...verdict,
    entries: entries.filter((e) => e.link.verdict === verdict.id).sort(byPosition),
  }));
}

/**
 * Position that puts a card at `index` of a lane. `lane` must not contain the card itself.
 * Halving a gap runs out of precision only after about 50 moves into the same spot.
 */
export function positionAt(lane: BoardEntry[], index: number): number {
  const before = lane[index - 1]?.link.position;
  const after = lane[index]?.link.position;
  if (before === undefined && after === undefined) return 1;
  if (before === undefined) return after! - 1;
  if (after === undefined) return before + 1;
  return (before + after) / 2;
}

/** Live references per project, for the navigation. */
export function countByProject(links: ProjectItem[], items: Item[]): Map<string, number> {
  const live = new Set(items.map((item) => item.id));
  const counts = new Map<string, number>();
  for (const link of links) {
    if (link.deleted_at || !live.has(link.item_id)) continue;
    counts.set(link.project_id, (counts.get(link.project_id) ?? 0) + 1);
  }
  return counts;
}

export function sortProjects(projects: Project[]): Project[] {
  return [...projects].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
}
