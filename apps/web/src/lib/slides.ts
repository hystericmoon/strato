import type { BoardEntry, BoardLane, Project } from '@strato/shared';

export interface CoverSlide {
  kind: 'cover';
  id: 'cover';
  title: string;
  question: string | null;
}

export interface ReferenceSlide {
  kind: 'reference';
  /** The link id: one item can sit on several boards, a link only on one. */
  id: string;
  title: string;
  verdict: string;
  /** The user's note, else the page's description. */
  text: string | null;
  entry: BoardEntry;
}

export type Slide = CoverSlide | ReferenceSlide;

const filled = (value: string | null | undefined) => value?.trim() || null;

/** A cover, then one slide per reference in lane order. Empty lanes add nothing. */
export function buildSlides(project: Project, lanes: BoardLane[]): Slide[] {
  return [
    { kind: 'cover', id: 'cover', title: project.name, question: filled(project.question) },
    ...lanes.flatMap((lane) =>
      lane.entries.map(
        (entry): ReferenceSlide => ({
          kind: 'reference',
          id: entry.link.id,
          title: entry.item.title,
          verdict: lane.label,
          text: filled(entry.item.note) ?? filled(entry.item.description),
          entry,
        }),
      ),
    ),
  ];
}
