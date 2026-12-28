import { useEffect, useRef, useState, type DragEvent, type KeyboardEvent } from 'react';
import { Ellipsis, FileText, Globe, Image as ImageIcon } from 'lucide-react';
import { VERDICTS, getDomain, type BoardEntry, type VerdictId } from '@strato/shared';

interface BoardCardProps {
  entry: BoardEntry;
  imageSrc: string | null;
  verdict: VerdictId;
  selected: boolean;
  /** The limit is reached and this card is not part of it. */
  selectDisabled: boolean;
  canMoveUp: boolean;
  canMoveDown: boolean;
  draggable: boolean;
  onOpen: () => void;
  onSelectChange: (selected: boolean) => void;
  onMoveLane: (verdict: VerdictId) => void;
  onMoveStep: (step: -1 | 1) => void;
  onRemove: () => void;
  onDragStart: (e: DragEvent) => void;
  onDragEnd: () => void;
}

const ITEMS = '[role^=menuitem]';

function CardMenu({
  entry,
  verdict,
  canMoveUp,
  canMoveDown,
  onMoveLane,
  onMoveStep,
  onRemove,
}: Pick<
  BoardCardProps,
  'entry' | 'verdict' | 'canMoveUp' | 'canMoveDown' | 'onMoveLane' | 'onMoveStep' | 'onRemove'
>) {
  /** Which item takes focus when the menu opens. Null: closed. */
  const [open, setOpen] = useState<'first' | 'last' | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const label = `Move or remove ${entry.item.title}`;

  useEffect(() => {
    if (!open) return;
    const items = rootRef.current?.querySelectorAll<HTMLElement>(ITEMS);
    items?.[open === 'first' ? 0 : items.length - 1]?.focus();
    const onPointerDown = (e: PointerEvent) => {
      if (!rootRef.current?.contains(e.target as Node)) setOpen(null);
    };
    document.addEventListener('pointerdown', onPointerDown);
    return () => document.removeEventListener('pointerdown', onPointerDown);
  }, [open]);

  function close() {
    buttonRef.current?.focus();
    setOpen(null);
  }

  function onKeyDown(e: KeyboardEvent) {
    const items = [...(rootRef.current?.querySelectorAll<HTMLElement>(ITEMS) ?? [])];
    const at = items.indexOf(document.activeElement as HTMLElement);
    const go = (i: number) => {
      e.preventDefault();
      items[(i + items.length) % items.length]?.focus();
    };
    if (e.key === 'ArrowDown') go(at + 1);
    else if (e.key === 'ArrowUp') go(at - 1);
    else if (e.key === 'Home') go(0);
    else if (e.key === 'End') go(items.length - 1);
    else if (e.key === 'Escape') {
      e.preventDefault();
      close();
    } else if (e.key === 'Tab') {
      // Not prevented: the browser moves on from the menu button.
      close();
    }
  }

  const choose = (action: () => void) => {
    close();
    action();
  };

  const itemClass =
    'w-full min-h-[34px] pointer-coarse:min-h-[44px] px-3 rounded-md flex items-center gap-2 text-left text-sm text-[var(--text-primary)] hover:bg-[var(--bg-subtle)] focus:bg-[var(--bg-subtle)] aria-disabled:text-[var(--text-muted)] aria-disabled:hover:bg-transparent';

  return (
    <div ref={rootRef} className="relative z-10 shrink-0">
      <button
        ref={buttonRef}
        type="button"
        data-card-menu={entry.item.id}
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open !== null}
        onClick={() => setOpen((v) => (v ? null : 'first'))}
        onKeyDown={(e) => {
          if (e.key !== 'ArrowDown' && e.key !== 'ArrowUp') return;
          e.preventDefault();
          setOpen(e.key === 'ArrowDown' ? 'first' : 'last');
        }}
        className="w-8 h-8 pointer-coarse:w-11 pointer-coarse:h-11 max-sm:w-11 max-sm:h-11 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
      >
        <Ellipsis className="w-4 h-4" aria-hidden="true" />
      </button>
      {open && (
        <div
          role="menu"
          aria-label={label}
          onKeyDown={onKeyDown}
          className="absolute right-0 top-full mt-1 w-52 p-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-strong)] shadow-[var(--shadow-elevated)] z-30"
        >
          {VERDICTS.map((v) => (
            <button
              key={v.id}
              type="button"
              role="menuitemradio"
              tabIndex={-1}
              aria-checked={v.id === verdict}
              onClick={() => choose(() => v.id !== verdict && onMoveLane(v.id))}
              className={itemClass}
            >
              <span aria-hidden="true" className="w-4 text-center">
                {v.id === verdict ? '●' : '○'}
              </span>
              {v.label}
            </button>
          ))}
          <div role="separator" className="my-1 border-t border-[var(--border-subtle)]" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={!canMoveUp}
            onClick={() => canMoveUp && choose(() => onMoveStep(-1))}
            className={`${itemClass} pl-9`}
          >
            Move up
          </button>
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            aria-disabled={!canMoveDown}
            onClick={() => canMoveDown && choose(() => onMoveStep(1))}
            className={`${itemClass} pl-9`}
          >
            Move down
          </button>
          <div role="separator" className="my-1 border-t border-[var(--border-subtle)]" />
          <button
            type="button"
            role="menuitem"
            tabIndex={-1}
            onClick={() => choose(onRemove)}
            className={`${itemClass} pl-9`}
          >
            Remove from project
          </button>
        </div>
      )}
    </div>
  );
}

export function BoardCard(props: BoardCardProps) {
  const { entry, imageSrc, selected, selectDisabled, draggable, onOpen, onSelectChange } = props;
  const { item } = entry;
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const cover = imageSrc && failedSrc !== imageSrc ? imageSrc : null;
  const domain = getDomain(item.url);
  // The user's own words beat scraped ones.
  const snippet = item.note || item.description;
  const TileIcon = item.type === 'image' ? ImageIcon : item.type === 'note' ? FileText : Globe;

  return (
    <article
      data-testid="board-card"
      draggable={draggable}
      onDragStart={props.onDragStart}
      onDragEnd={props.onDragEnd}
      className="group relative space-y-2"
    >
      <div
        className={`rounded-lg border overflow-hidden bg-[var(--bg-subtle)] group-hover:border-[var(--border-strong)] ui-transition ${
          selected ? 'border-[var(--accent)] ring-1 ring-[var(--accent)]' : 'border-[var(--border-subtle)]'
        }`}
      >
        {cover ? (
          <img
            src={cover}
            alt={item.title}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            draggable={false}
            onError={() => setFailedSrc(imageSrc)}
            className="block w-full h-auto max-h-[360px] object-cover object-top"
          />
        ) : (
          <div className="aspect-[16/10] p-4 flex flex-col justify-between gap-2">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] font-mono-code">
              <TileIcon className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span className="truncate">
                {domain || (item.type === 'image' ? 'Image' : 'Personal note')}
              </span>
            </div>
            {/* The title is exposed once, as the card heading below. */}
            <p aria-hidden="true" className="my-auto text-sm font-semibold line-clamp-3 leading-snug break-words">
              {item.title}
            </p>
          </div>
        )}
      </div>

      <div className="space-y-1">
        <h3 className="font-display text-[0.875rem] leading-snug font-semibold text-[var(--text-primary)]">
          {/* Stretched button: the ::after covers the whole card. */}
          <button
            type="button"
            data-item-open={item.id}
            onClick={onOpen}
            className="block w-full min-h-6 text-left break-words group-hover:text-[var(--accent)] ui-transition after:absolute after:inset-0 after:content-['']"
          >
            <span className="line-clamp-3">{item.title}</span>
          </button>
        </h3>
        {snippet && (
          <p className="text-xs leading-relaxed text-[var(--text-secondary)] line-clamp-3 break-words">
            {snippet}
          </p>
        )}
      </div>

      <div className="flex items-center justify-between gap-2">
        <label
          className={`relative z-10 min-h-8 pointer-coarse:min-h-11 max-sm:min-h-11 pr-2 inline-flex items-center text-xs font-medium text-[var(--text-secondary)] ${
            selectDisabled ? 'opacity-55' : ''
          }`}
        >
          <input
            type="checkbox"
            checked={selected}
            disabled={selectDisabled}
            onChange={(e) => onSelectChange(e.target.checked)}
            aria-label={`Select ${item.title} to compare`}
            className="w-6 h-6 shrink-0 accent-[var(--accent)] dark:[color-scheme:dark]"
          />
          <span aria-hidden="true" className="pl-2">
            Compare
          </span>
        </label>
        <CardMenu
          entry={entry}
          verdict={props.verdict}
          canMoveUp={props.canMoveUp}
          canMoveDown={props.canMoveDown}
          onMoveLane={props.onMoveLane}
          onMoveStep={props.onMoveStep}
          onRemove={props.onRemove}
        />
      </div>
    </article>
  );
}
