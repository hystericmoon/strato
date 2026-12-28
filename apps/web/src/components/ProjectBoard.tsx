import { Suspense, lazy, useEffect, useMemo, useRef, useState, type DragEvent } from 'react';
import { Loader2, Pencil, Plus, RefreshCw, SquareKanban } from 'lucide-react';
import {
  MAX_COMPARE,
  MIN_COMPARE,
  VERDICTS,
  buildBoard,
  parseSearch,
  positionAt,
  searchScore,
  type BoardEntry,
  type BoardLane,
  type Item,
  type Project,
  type ProjectItem,
  type VerdictId,
} from '@strato/shared';
import { focusAfterRemoval } from '../lib/focus';
import { useSettled } from '../hooks/useSettled';
import { BoardCard } from './BoardCard';

const AddReferencesDialog = lazy(() =>
  import('./AddReferencesDialog').then((m) => ({ default: m.AddReferencesDialog }))
);
const CompareDialog = lazy(() =>
  import('./CompareDialog').then((m) => ({ default: m.CompareDialog }))
);
const PresentDialog = lazy(() =>
  import('./PresentDialog').then((m) => ({ default: m.PresentDialog }))
);

interface ProjectBoardProps {
  /** Undefined until it has loaded, or if it could not be. */
  project: Project | undefined;
  links: ProjectItem[];
  items: Item[];
  loading: boolean;
  error: string | null;
  searchQuery: string;
  getImageSrc: (item: Item) => string | null;
  onRetry: () => void;
  onClearSearch: () => void;
  onOpenItem: (item: Item) => void;
  onEdit: () => void;
  onAdd: (itemId: string, verdict: VerdictId, position: number) => Promise<void>;
  onMove: (linkId: string, verdict: VerdictId, position: number) => Promise<void>;
  onRemove: (linkId: string) => Promise<void>;
  /** Removal from a card: the app offers Undo. */
  onRemoveCard: (linkId: string) => void;
  onNotify: (message: string) => void;
}

/** Where a dragged card would land: `index` counts the lane without that card. */
interface DropSpot {
  lane: VerdictId;
  index: number;
}

const secondaryButton =
  'min-h-[44px] sm:min-h-[36px] px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-subtle)] aria-disabled:text-[var(--text-muted)] aria-disabled:border-[var(--border-subtle)] aria-disabled:hover:bg-[var(--bg-surface)] ui-transition whitespace-nowrap';
const primaryButton =
  'min-h-[44px] sm:min-h-[36px] px-4 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium inline-flex items-center gap-1.5 ui-transition whitespace-nowrap';

const insertionLine = <div aria-hidden="true" className="h-0.5 -my-[11px] rounded-full bg-[var(--accent)]" />;

export function ProjectBoard({
  project,
  links,
  items,
  loading,
  error,
  searchQuery,
  getImageSrc,
  onRetry,
  onClearSearch,
  onOpenItem,
  onEdit,
  onAdd,
  onMove,
  onRemove,
  onRemoveCard,
  onNotify,
}: ProjectBoardProps) {
  const [selected, setSelected] = useState<string[]>([]);
  const [dialog, setDialog] = useState<'add' | 'compare' | 'present' | null>(null);
  const [announcement, setAnnouncement] = useState('');
  const [drop, setDrop] = useState<DropSpot | null>(null);
  const dragged = useRef<string | null>(null);
  /** Item whose menu button takes focus once it has moved. */
  const focusAfterMove = useRef<string | null>(null);

  const lanes = useMemo<BoardLane[]>(
    () => buildBoard(project?.id ?? '', links, items),
    [project?.id, links, items]
  );
  const all = useMemo(() => lanes.flatMap((l) => l.entries), [lanes]);
  const searching = searchQuery.trim() !== '';
  const visible = useMemo(() => {
    if (!searching) return lanes;
    const query = parseSearch(searchQuery);
    return lanes.map((lane) => ({
      ...lane,
      entries: lane.entries.filter((e) => searchScore(e.item, query) > 0),
    }));
  }, [lanes, searching, searchQuery]);
  const matchCount = visible.reduce((n, l) => n + l.entries.length, 0);
  const matchText = useSettled(
    searching ? `${matchCount} ${matchCount === 1 ? 'match' : 'matches'} on this board` : '',
    500
  );

  // A card that leaves the board leaves the selection.
  const chosen = all.filter((e) => selected.includes(e.item.id));
  useEffect(() => {
    if (chosen.length !== selected.length) setSelected(chosen.map((e) => e.item.id));
  }, [chosen, selected.length]);
  if (dialog === 'compare' && chosen.length < MIN_COMPARE) setDialog(null);
  const canCompare = chosen.length >= MIN_COMPARE;

  useEffect(() => {
    const id = focusAfterMove.current;
    if (!id) return;
    focusAfterMove.current = null;
    document.querySelector<HTMLElement>(`[data-card-menu="${CSS.escape(id)}"]`)?.focus();
  }, [lanes]);

  const report = (write: Promise<void>) =>
    void write.catch((err) => {
      setAnnouncement('');
      onNotify(err instanceof Error ? err.message : 'Unable to update the board.');
    });

  /** Puts a card at `index` of a lane, counted without the card itself. */
  function moveTo(entry: BoardEntry, verdict: VerdictId, index: number) {
    const lane = lanes.find((l) => l.id === verdict)!;
    const others = lane.entries.filter((e) => e.item.id !== entry.item.id);
    if (entry.link.verdict === verdict && lane.entries.indexOf(entry) === index) return;
    setAnnouncement(`Moved to ${lane.label}, ${index + 1} of ${others.length + 1}`);
    report(onMove(entry.link.id, verdict, positionAt(others, index)));
  }

  function moveFromMenu(entry: BoardEntry, verdict: VerdictId, index: number) {
    focusAfterMove.current = entry.item.id;
    moveTo(entry, verdict, index);
  }

  function removeCard(entry: BoardEntry, lane: BoardLane) {
    const at = lane.entries.findIndex((e) => e.item.id === entry.item.id);
    const neighbor =
      lane.entries[at + 1] ?? lane.entries[at - 1] ?? all.find((e) => e.item.id !== entry.item.id);
    focusAfterRemoval(neighbor?.item.id);
    onRemoveCard(entry.link.id);
  }

  function endDrag() {
    dragged.current = null;
    setDrop(null);
  }

  function dragOver(e: DragEvent<HTMLElement>, lane: BoardLane) {
    if (!dragged.current || searching) return;
    e.preventDefault();
    const cards = [...e.currentTarget.querySelectorAll<HTMLElement>('[data-board-item]')].filter(
      (el) => el.dataset.boardItem !== dragged.current
    );
    const before = cards.findIndex((el) => {
      const box = el.getBoundingClientRect();
      return e.clientY < box.top + box.height / 2;
    });
    const index = before < 0 ? cards.length : before;
    if (drop?.lane !== lane.id || drop.index !== index) setDrop({ lane: lane.id, index });
  }

  function onDrop(e: DragEvent, lane: BoardLane) {
    const entry = all.find((x) => x.item.id === dragged.current);
    if (!entry || !drop || drop.lane !== lane.id) return endDrag();
    e.preventDefault();
    endDrag();
    moveTo(entry, lane.id, drop.index);
  }

  if (error) {
    return (
      <>
        <h1 className="studio-heading-md mb-6">Project</h1>
        <div
          role="alert"
          className="rounded-xl bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] p-5 flex flex-wrap items-center justify-between gap-4"
        >
          <div>
            <h2 className="text-sm font-semibold">Unable to load this project</h2>
            <p className="text-sm mt-1">{error}</p>
          </div>
          <button type="button" onClick={onRetry} className={primaryButton}>
            <RefreshCw className="w-4 h-4" aria-hidden="true" />
            <span>Retry</span>
          </button>
        </div>
      </>
    );
  }

  if (loading || !project) {
    return (
      <>
        <h1 className="studio-heading-md mb-6">{project?.name ?? 'Project'}</h1>
        <div className="space-y-4" role="status" aria-live="polite">
          <div className="flex items-center gap-2 text-sm text-[var(--text-secondary)]">
            <Loader2 className="w-4 h-4 animate-spin text-[var(--accent)]" aria-hidden="true" />
            <span>Loading your project...</span>
          </div>
          <div aria-hidden="true" className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {VERDICTS.map((v) => (
              <div key={v.id} className="space-y-4">
                <div className="h-10 border-b-2 border-[var(--border-subtle)]" />
                <div className="aspect-[16/10] rounded-lg bg-[var(--bg-subtle)]" />
                <div className="h-4 w-3/4 rounded bg-[var(--bg-subtle)]" />
              </div>
            ))}
          </div>
        </div>
      </>
    );
  }

  const empty = all.length === 0;

  return (
    <>
      <div className="mb-6 flex flex-col xl:flex-row xl:items-start justify-between gap-4">
        <div className="min-w-0 space-y-1.5">
          <h1 className="studio-heading-md text-[var(--text-primary)] break-words">{project.name}</h1>
          {project.question ? (
            <p className="text-[1rem] leading-relaxed text-[var(--text-secondary)] max-w-2xl break-words">
              {project.question}
            </p>
          ) : (
            <button
              type="button"
              onClick={onEdit}
              className="min-h-[44px] sm:min-h-[28px] -ml-1 px-1 rounded-md text-sm text-left text-[var(--text-muted)] hover:text-[var(--text-primary)] hover:underline"
            >
              Add the question you're answering
            </button>
          )}
        </div>
        <div className="shrink-0 space-y-1.5 xl:text-right">
          <div className="flex flex-wrap items-center gap-2 xl:justify-end">
            <button type="button" onClick={onEdit} className={secondaryButton}>
              <Pencil className="w-4 h-4" aria-hidden="true" />
              Edit
            </button>
            {!empty && (
              <>
                <button type="button" onClick={() => setDialog('add')} className={secondaryButton}>
                  <Plus className="w-4 h-4" aria-hidden="true" />
                  Add references
                </button>
                <button
                  type="button"
                  aria-disabled={!canCompare}
                  aria-describedby={canCompare ? undefined : 'compare-help'}
                  onClick={() => canCompare && setDialog('compare')}
                  className={secondaryButton}
                >
                  {chosen.length > 0 && canCompare ? `Compare ${chosen.length} selected` : 'Compare'}
                </button>
                <button type="button" onClick={() => setDialog('present')} className={primaryButton}>
                  Present
                </button>
              </>
            )}
          </div>
          {!empty && !canCompare && (
            <p id="compare-help" className="text-xs text-[var(--text-muted)]">
              Select {MIN_COMPARE} to {MAX_COMPARE} references to compare
            </p>
          )}
        </div>
      </div>

      <p role="status" className="sr-only">
        {announcement}
      </p>
      <p role="status" className="sr-only">
        {matchText}
      </p>

      {empty ? (
        <div className="py-14 px-6 text-center max-w-lg mx-auto space-y-4">
          <div className="w-11 h-11 rounded-xl bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center mx-auto">
            <SquareKanban className="w-5 h-5" aria-hidden="true" />
          </div>
          <div className="space-y-1.5">
            <h2 className="studio-heading-md">Sort what you've saved</h2>
            <p className="text-sm text-[var(--text-secondary)]">
              Add references, then decide what to steal, what to learn from and what to avoid.
            </p>
          </div>
          <button type="button" onClick={() => setDialog('add')} className={primaryButton}>
            <Plus className="w-4 h-4" aria-hidden="true" />
            Add references
          </button>
        </div>
      ) : searching && matchCount === 0 ? (
        <div className="py-14 px-6 text-center max-w-lg mx-auto space-y-4">
          <h2 className="studio-heading-md">No matching references on this board</h2>
          <button
            type="button"
            onClick={() => {
              onClearSearch();
              // The button that did this goes away.
              document.getElementById('main-content')?.focus({ preventScroll: true });
            }}
            className={secondaryButton}
          >
            Clear search
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-x-6 gap-y-10">
          {visible.map((lane, laneIndex) => {
            const full = lanes[laneIndex];
            const over = drop?.lane === lane.id ? drop.index : null;
            // Position among the cards other than the one being dragged.
            let slot = 0;
            return (
              <section
                key={lane.id}
                aria-labelledby={`lane-${lane.id}`}
                onDragOver={(e) => dragOver(e, full)}
                onDragLeave={(e) => {
                  if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setDrop(null);
                }}
                onDrop={(e) => onDrop(e, full)}
                className="min-w-0 flex flex-col gap-5"
              >
                <div className="pb-2 border-b-2 border-[var(--text-primary)] flex items-end justify-between gap-3">
                  <div className="min-w-0">
                    <h2 id={`lane-${lane.id}`} className="studio-title">
                      {lane.label}
                    </h2>
                    <p className="text-xs text-[var(--text-secondary)]">{lane.hint}</p>
                  </div>
                  <span className="font-mono-code text-xs tabular-nums text-[var(--text-muted)]">
                    {lane.entries.length}
                    <span className="sr-only"> {lane.entries.length === 1 ? 'reference' : 'references'}</span>
                  </span>
                </div>
                {lane.entries.length === 0 ? (
                  <>
                    {over !== null && insertionLine}
                    <p className="rounded-lg border border-dashed border-[var(--border-strong)] px-4 py-8 text-center text-sm text-[var(--text-muted)]">
                      {full.entries.length === 0 ? 'Nothing here yet.' : 'No matches in this lane.'}
                    </p>
                  </>
                ) : (
                  <ul role="list" aria-labelledby={`lane-${lane.id}`} className="flex flex-col gap-5">
                    {lane.entries.map((entry) => {
                      const at = full.entries.findIndex((e) => e.item.id === entry.item.id);
                      const isDragged = dragged.current === entry.item.id;
                      const lineBefore = !isDragged && over === slot;
                      if (!isDragged) slot += 1;
                      return (
                        <li key={entry.item.id} data-board-item={entry.item.id} className="flex flex-col gap-5">
                          {lineBefore && insertionLine}
                          <BoardCard
                            entry={entry}
                            imageSrc={getImageSrc(entry.item)}
                            verdict={lane.id}
                            selected={selected.includes(entry.item.id)}
                            selectDisabled={
                              chosen.length >= MAX_COMPARE && !selected.includes(entry.item.id)
                            }
                            canMoveUp={!searching && at > 0}
                            canMoveDown={!searching && at < full.entries.length - 1}
                            draggable={!searching}
                            onOpen={() => onOpenItem(entry.item)}
                            onSelectChange={(on) =>
                              setSelected((prev) =>
                                on
                                  ? [...prev, entry.item.id]
                                  : prev.filter((id) => id !== entry.item.id)
                              )
                            }
                            onMoveLane={(verdict) =>
                              moveFromMenu(
                                entry,
                                verdict,
                                lanes.find((l) => l.id === verdict)!.entries.length
                              )
                            }
                            onMoveStep={(step) => moveFromMenu(entry, lane.id, at + step)}
                            onRemove={() => removeCard(entry, lane)}
                            onDragStart={(e) => {
                              e.dataTransfer.setData('text/plain', entry.item.title);
                              e.dataTransfer.effectAllowed = 'move';
                              dragged.current = entry.item.id;
                            }}
                            onDragEnd={endDrag}
                          />
                        </li>
                      );
                    })}
                    {over !== null && over === slot && <li aria-hidden="true">{insertionLine}</li>}
                  </ul>
                )}
              </section>
            );
          })}
        </div>
      )}

      {dialog && (
        <Suspense fallback={null}>
          {dialog === 'add' ? (
            <AddReferencesDialog
              project={project}
              lanes={lanes}
              items={items}
              getImageSrc={getImageSrc}
              onAdd={onAdd}
              onMove={onMove}
              onRemove={onRemove}
              onClose={() => setDialog(null)}
            />
          ) : dialog === 'compare' ? (
            <CompareDialog entries={chosen} getImageSrc={getImageSrc} onClose={() => setDialog(null)} />
          ) : (
            <PresentDialog
              project={project}
              lanes={lanes}
              getImageSrc={getImageSrc}
              onClose={() => setDialog(null)}
            />
          )}
        </Suspense>
      )}
    </>
  );
}
