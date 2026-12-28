import { useDeferredValue, useEffect, useMemo, useRef, useState } from 'react';
import { Check, FileText, Globe, Image as ImageIcon, Search, X } from 'lucide-react';
import {
  VERDICTS,
  getDomain,
  parseSearch,
  positionAt,
  searchScore,
  type BoardLane,
  type Item,
  type Project,
  type VerdictId,
} from '@strato/shared';
import { useMountedRef } from '../hooks/useMountedRef';
import { ModalDialog } from './ModalDialog';

interface AddReferencesDialogProps {
  project: Project;
  /** The project's board, to see what is already on it. */
  lanes: BoardLane[];
  items: Item[];
  getImageSrc: (item: Item) => string | null;
  onAdd: (itemId: string, verdict: VerdictId, position: number) => Promise<void>;
  onMove: (linkId: string, verdict: VerdictId, position: number) => Promise<void>;
  onRemove: (linkId: string) => Promise<void>;
  onClose: () => void;
}

const PAGE = 60;
const TYPE_LABELS: Record<string, string> = { link: 'Link', image: 'Image', note: 'Note' };

function Thumb({ item, src }: { item: Item; src: string | null }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const Icon = item.type === 'image' ? ImageIcon : item.type === 'note' ? FileText : Globe;
  return (
    <span className="w-16 h-12 rounded-md overflow-hidden shrink-0 bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center text-[var(--text-muted)]">
      {src && failedSrc !== src ? (
        <img
          src={src}
          alt=""
          width={64}
          height={48}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailedSrc(src)}
          className="w-full h-full object-cover object-top"
        />
      ) : (
        <Icon className="w-4 h-4" aria-hidden="true" />
      )}
    </span>
  );
}

export function AddReferencesDialog({
  project,
  lanes,
  items,
  getImageSrc,
  onAdd,
  onMove,
  onRemove,
  onClose,
}: AddReferencesDialogProps) {
  const [query, setQuery] = useState('');
  const deferredQuery = useDeferredValue(query);
  const [limit, setLimit] = useState(PAGE);
  const [status, setStatus] = useState('');
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const listRef = useRef<HTMLUListElement>(null);
  const focusRow = useRef<number | null>(null);
  const mounted = useMountedRef();

  const matches = useMemo(() => {
    if (!deferredQuery.trim()) return items;
    const parsed = parseSearch(deferredQuery);
    return items
      .map((item) => ({ item, score: searchScore(item, parsed) }))
      .filter((m) => m.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((m) => m.item);
  }, [items, deferredQuery]);
  const shown = matches.slice(0, limit);

  // "Show more" can remove itself: carry focus on to the first new row.
  useEffect(() => {
    if (focusRow.current === null) return;
    listRef.current?.children[focusRow.current]?.querySelector('button')?.focus();
    focusRow.current = null;
  }, [limit]);

  function toggle(item: Item, verdict: VerdictId, label: string) {
    const current = lanes.flatMap((l) => l.entries).find((e) => e.item.id === item.id);
    const lane = lanes.find((l) => l.id === verdict)!;
    const end = positionAt(
      lane.entries.filter((e) => e.item.id !== item.id),
      lane.entries.filter((e) => e.item.id !== item.id).length
    );
    setErrorMessage(null);
    let write: Promise<void>;
    if (!current) {
      write = onAdd(item.id, verdict, end);
      setStatus(`Added to ${label}`);
    } else if (current.link.verdict === verdict) {
      write = onRemove(current.link.id);
      setStatus(`Removed from ${label}`);
    } else {
      write = onMove(current.link.id, verdict, end);
      setStatus(`Moved to ${label}`);
    }
    write.catch((err) => {
      if (!mounted.current) return;
      setStatus('');
      setErrorMessage(err instanceof Error ? err.message : 'Unable to update the board.');
    });
  }

  return (
    <ModalDialog
      onClose={onClose}
      labelledBy="add-references-title"
      className="m-auto w-[calc(100%-1rem)] sm:w-[calc(100%-2rem)] max-w-3xl rounded-2xl bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] border border-[var(--border-subtle)] max-h-[92dvh] overflow-hidden"
    >
      <div className="flex flex-col h-[min(92dvh,44rem)]">
        <div className="p-4 sm:p-6 sm:pb-4 space-y-3 border-b border-[var(--border-subtle)]">
          <div className="flex items-start justify-between gap-3">
            <h2 id="add-references-title" className="studio-heading-md min-w-0 break-words line-clamp-2">
              Add references to {project.name}
            </h2>
            <button
              type="button"
              onClick={onClose}
              aria-label="Close add references dialog"
              className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center shrink-0 text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
            >
              <X className="w-5 h-5" aria-hidden="true" />
            </button>
          </div>
          {items.length > 0 && (
            <div className="relative flex items-center">
              <Search className="w-4 h-4 absolute left-3 text-[var(--text-muted)] pointer-events-none" aria-hidden="true" />
              <label htmlFor="add-references-search" className="sr-only">
                Search your references
              </label>
              <input
                id="add-references-search"
                type="search"
                data-autofocus
                autoComplete="off"
                spellCheck={false}
                value={query}
                onChange={(e) => {
                  setQuery(e.target.value);
                  setLimit(PAGE);
                }}
                placeholder="Describe what you remember"
                className="w-full min-w-0 h-11 sm:h-10 pl-9 pr-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
              />
            </div>
          )}
        </div>

        <div tabIndex={-1} className="flex-1 min-h-0 overflow-y-auto studio-scroll px-4 sm:px-6">
          {errorMessage && (
            <div
              role="alert"
              className="mt-3 rounded-lg px-3.5 py-2.5 bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm"
            >
              {errorMessage}
            </div>
          )}
          {items.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-secondary)]">
              Your library is empty. Save a reference first, then add it here.
            </p>
          ) : matches.length === 0 ? (
            <p className="py-10 text-center text-sm text-[var(--text-secondary)]">
              No matching references. Try describing it in other words.
            </p>
          ) : (
            <ul ref={listRef} role="list" aria-label="Your references" className="divide-y divide-[var(--border-subtle)]">
              {shown.map((item) => {
                const verdict = lanes.find((l) => l.entries.some((e) => e.item.id === item.id))?.id;
                return (
                  <li key={item.id} className="py-3 flex flex-col sm:flex-row sm:items-center gap-2.5 sm:gap-4">
                    <div className="flex items-center gap-3 min-w-0 flex-1">
                      <Thumb item={item} src={getImageSrc(item)} />
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--text-primary)] line-clamp-2 break-words">
                          {item.title}
                        </p>
                        <p className="text-xs text-[var(--text-muted)] truncate">
                          {getDomain(item.url) || TYPE_LABELS[item.type]}
                        </p>
                      </div>
                    </div>
                    <div role="group" aria-label={`Verdict for ${item.title}`} className="flex flex-wrap gap-1.5 shrink-0">
                      {VERDICTS.map((v) => {
                        const pressed = verdict === v.id;
                        return (
                          <button
                            key={v.id}
                            type="button"
                            aria-pressed={pressed}
                            onClick={() => toggle(item, v.id, v.label)}
                            className={`min-h-[30px] pointer-coarse:min-h-[44px] max-sm:min-h-[44px] px-2.5 rounded-md text-xs inline-flex items-center gap-1 border ui-transition whitespace-nowrap ${
                              pressed
                                ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] border-[var(--accent)] font-semibold'
                                : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)] font-medium'
                            }`}
                          >
                            {pressed && <Check className="w-3 h-3 shrink-0" aria-hidden="true" />}
                            {v.label}
                          </button>
                        );
                      })}
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
          {matches.length > limit && (
            <div className="py-3 text-center">
              <button
                type="button"
                onClick={() => {
                  focusRow.current = limit;
                  setLimit((n) => n + PAGE);
                }}
                className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium hover:bg-[var(--bg-hover)] ui-transition"
              >
                Show more
              </button>
            </div>
          )}
        </div>

        <div className="px-4 sm:px-6 py-3 border-t border-[var(--border-subtle)] flex items-center justify-between gap-3">
          <p role="status" className="text-sm text-[var(--text-secondary)] min-w-0">
            {status}
          </p>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] sm:min-h-[38px] px-5 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium shrink-0 ui-transition"
          >
            Done
          </button>
        </div>
      </div>
    </ModalDialog>
  );
}
