import { useId, useState, type ReactNode } from 'react';
import { ExternalLink, X } from 'lucide-react';
import {
  getDomain,
  isSafeDisplayUrl,
  itemColors,
  itemPatterns,
  itemPlatform,
  PATTERNS,
  PLATFORMS,
  SWATCHES,
  VERDICTS,
  type BoardEntry,
  type Item,
} from '@strato/shared';
import { ModalDialog } from './ModalDialog';

interface CompareDialogProps {
  entries: BoardEntry[];
  getImageSrc: (item: Item) => string | null;
  onClose: () => void;
}

interface Row {
  label: string;
  /** null: this reference has no value here. */
  value: (entry: BoardEntry) => ReactNode | null;
}

const suggested = (
  <span className="ml-2 inline-block rounded border border-[var(--border-strong)] px-1.5 text-xs text-[var(--text-muted)]">
    Suggested
  </span>
);

const ROWS: Row[] = [
  { label: 'Verdict', value: ({ link }) => VERDICTS.find((v) => v.id === link.verdict)?.label ?? null },
  {
    label: 'Why you saved it',
    value: ({ item }) =>
      item.note?.trim() ? <span className="whitespace-pre-line">{item.note.trim()}</span> : null,
  },
  {
    label: 'Pattern',
    value: ({ item }) => {
      const { value, guessed } = itemPatterns(item);
      if (value.length === 0) return null;
      const labels = PATTERNS.filter((p) => value.includes(p.id)).map((p) => p.label);
      return (
        <>
          {labels.join(', ')}
          {guessed && suggested}
        </>
      );
    },
  },
  {
    label: 'Platform',
    value: ({ item }) => {
      const { value, guessed } = itemPlatform(item);
      const platform = PLATFORMS.find((p) => p.id === value);
      return platform ? (
        <>
          {platform.label}
          {guessed && suggested}
        </>
      ) : null;
    },
  },
  {
    label: 'Colours',
    value: ({ item }) => {
      const colors = itemColors(item);
      return colors.length ? (
        <ul role="list" className="flex flex-wrap gap-x-3 gap-y-1">
          {colors.map((color) => (
            <li key={color} className="flex items-center gap-1.5">
              <span
                aria-hidden="true"
                className="h-4 w-4 shrink-0 rounded-full border border-[var(--border-input)]"
                style={{ backgroundColor: SWATCHES[color].hex }}
              />
              {SWATCHES[color].name}
            </li>
          ))}
        </ul>
      ) : null;
    },
  },
  {
    label: 'Link',
    value: ({ item }) => {
      if (!isSafeDisplayUrl(item.url)) return null;
      const domain = getDomain(item.url);
      return (
        <a
          href={item.url!}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-[38px] max-w-full items-center gap-2 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-subtle)] px-3 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] pointer-coarse:min-h-[44px] ui-transition"
        >
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="truncate">Open {domain || 'link'}</span>
          <span className="sr-only"> (opens in new tab)</span>
        </a>
      );
    },
  },
];

/** Same height in every column and never cropped, so sizes compare fairly. */
function CompareImage({ src, alt }: { src: string | null; alt: string }) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  return (
    <div className="flex h-[clamp(180px,44dvh,460px)] items-center justify-center overflow-hidden rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-2">
      {src && src !== failedSrc ? (
        <img
          src={src}
          alt={alt}
          referrerPolicy="no-referrer"
          onError={() => setFailedSrc(src)}
          className="h-full w-full object-contain"
        />
      ) : (
        <p className="text-sm text-[var(--text-muted)]">No image</p>
      )}
    </div>
  );
}

/**
 * References side by side. Every column is a subgrid of one grid, so each property sits on
 * the same line across columns. Below md the columns scroll sideways.
 */
export function CompareDialog({ entries, getImageSrc, onClose }: CompareDialogProps) {
  const id = useId();
  const rows = ROWS.filter((row) => entries.some((entry) => row.value(entry) !== null));
  const hasImages = entries.some((entry) => getImageSrc(entry.item));
  const headRows = hasImages ? 2 : 1;

  return (
    <ModalDialog
      onClose={onClose}
      labelledBy={`${id}-title`}
      className="m-auto w-[calc(100%-1rem)] max-w-[1400px] max-h-[92dvh] overflow-hidden rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] sm:w-[calc(100%-2rem)]"
    >
      <div className="flex max-h-[calc(92dvh-2px)] flex-col">
        <div className="flex items-center justify-between gap-3 border-b border-[var(--border-subtle)] py-2 pl-4 pr-2 sm:pl-6 sm:pr-4">
          <h2 id={`${id}-title`} className="studio-heading-md min-w-0">
            Compare references
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close comparison"
            className="flex h-11 w-11 shrink-0 items-center justify-center rounded-lg text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
          >
            <X className="h-5 w-5" aria-hidden="true" />
          </button>
        </div>

        {/* Focusable so both scroll directions work from the keyboard. */}
        <div
          role="region"
          aria-label="References side by side"
          tabIndex={0}
          className="studio-scroll relative min-h-0 flex-1 snap-x snap-mandatory scroll-px-4 overflow-auto rounded-b-2xl p-4 focus-visible:-outline-offset-2 md:snap-none sm:scroll-px-6 sm:px-6"
        >
          <div
            className="grid grid-flow-col auto-cols-[80%] gap-x-4 gap-y-4 md:auto-cols-[minmax(0,1fr)] md:gap-x-5"
            style={{ gridTemplateRows: `repeat(${headRows + rows.length}, auto)` }}
          >
            {entries.map((entry) => (
              <article
                key={entry.link.id}
                aria-labelledby={`${id}-${entry.link.id}`}
                className="grid min-w-0 snap-start grid-rows-subgrid"
                style={{ gridRow: `span ${headRows + rows.length}` }}
              >
                {hasImages && <CompareImage src={getImageSrc(entry.item)} alt={entry.item.title} />}
                <h3 id={`${id}-${entry.link.id}`} className="studio-title [overflow-wrap:anywhere]">
                  {entry.item.title}
                </h3>
                <dl className="grid grid-rows-subgrid" style={{ gridRow: `span ${rows.length}` }}>
                  {rows.map((row) => (
                    <div key={row.label} className="min-w-0 border-t border-[var(--border-subtle)] pt-3">
                      <dt className="text-xs font-medium text-[var(--text-muted)]">{row.label}</dt>
                      <dd className="mt-1 text-sm text-[var(--text-primary)] [overflow-wrap:anywhere]">
                        {row.value(entry) ?? <span className="text-[var(--text-muted)]">None</span>}
                      </dd>
                    </div>
                  ))}
                </dl>
              </article>
            ))}
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
