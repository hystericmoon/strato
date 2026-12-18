import { useState } from 'react';
import { ExternalLink, FileText, Globe, Heart, Image as ImageIcon, Trash2 } from 'lucide-react';
import { getDomain, isSafeDisplayUrl, type Collection, type Item } from '@strato/shared';

interface CompactListViewProps {
  items: Item[];
  getImageSrc: (item: Item) => string | null;
  collectionsById: Map<string, Collection>;
  onSelectItem: (item: Item) => void;
  onToggleFavorite: (item: Item) => void;
  onDeleteItem: (itemId: string) => void;
}

function formatDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

interface CompactRowProps {
  item: Item;
  imageSrc: string | null;
  collectionName: string | null;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onDelete: () => void;
}

function CompactRow({
  item,
  imageSrc,
  collectionName,
  onSelect,
  onToggleFavorite,
  onDelete,
}: CompactRowProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const safeCover =
    imageSrc && failedSrc !== imageSrc ? imageSrc : null;
  const safeHref = isSafeDisplayUrl(item.url) ? item.url : null;
  const domain = getDomain(item.url);

  return (
    <li
      data-testid="compact-list-row"
      className="group px-3.5 sm:px-4 py-3 flex items-center gap-3 sm:gap-4 hover:bg-[var(--bg-subtle)]/75 ui-transition"
    >
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Open ${item.title}`}
        className="w-12 h-9 rounded-md overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border-subtle)] flex items-center justify-center shrink-0"
      >
        {safeCover ? (
          <img
            src={safeCover}
            alt=""
            width={48}
            height={36}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setFailedSrc(imageSrc)}
            className="w-full h-full object-cover"
          />
        ) : item.type === 'image' ? (
          <ImageIcon className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
        ) : item.type === 'note' ? (
          <FileText className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
        ) : (
          <Globe className="w-4 h-4 text-[var(--text-muted)]" aria-hidden="true" />
        )}
      </button>

      <div className="flex-1 min-w-0">
        <button type="button" onClick={onSelect} className="text-left max-w-full block">
          <p className="text-sm font-semibold text-[var(--text-primary)] truncate group-hover:text-[var(--accent)] ui-transition">
            {item.title}
          </p>
        </button>

        <div className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)] min-w-0 mt-0.5">
          {domain && <span className="font-mono-code shrink-0 text-[var(--text-muted)]">{domain}</span>}
          {domain && item.description && (
            <span aria-hidden="true" className="shrink-0">
              ·
            </span>
          )}
          {item.description && <span className="truncate">{item.description}</span>}
        </div>
      </div>

      <div className="hidden xl:flex items-center gap-2 text-xs text-[var(--text-secondary)] shrink-0">
        {collectionName && (
          <span className="px-2 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] whitespace-nowrap">
            {collectionName}
          </span>
        )}
        {item.tags.length > 0 && (
          <span className="font-medium text-[var(--accent)] whitespace-nowrap">
            {item.tags.slice(0, 2).map((t) => `#${t}`).join(' ')}
          </span>
        )}
      </div>

      <span className="hidden sm:inline-block font-mono-code text-xs tabular-nums text-[var(--text-muted)] whitespace-nowrap shrink-0 w-24 text-right">
        {formatDate(item.created_at)}
      </span>

      <div className="flex items-center gap-1 shrink-0">
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={
            item.is_favorite
              ? `Remove ${item.title} from favorites`
              : `Add ${item.title} to favorites`
          }
          aria-pressed={item.is_favorite}
          className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
        >
          <Heart
            className={`w-4 h-4 ${
              item.is_favorite ? 'fill-[var(--accent)] text-[var(--accent)]' : ''
            }`}
            aria-hidden="true"
          />
        </button>

        {safeHref && (
          <a
            href={safeHref}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={`Open external link for ${item.title}`}
            className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </a>
        )}

        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${item.title}`}
          className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] ui-transition"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

export function CompactListView({
  items,
  getImageSrc,
  collectionsById,
  onSelectItem,
  onToggleFavorite,
  onDeleteItem,
}: CompactListViewProps) {
  return (
    <div
      data-testid="compact-list"
      className="rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] overflow-hidden"
    >
      <ul className="divide-y divide-[var(--border-subtle)]">
        {items.map((item) => (
          <CompactRow
            key={item.id}
            item={item}
            imageSrc={getImageSrc(item)}
            collectionName={
              item.collection_id ? collectionsById.get(item.collection_id)?.name ?? null : null
            }
            onSelect={() => onSelectItem(item)}
            onToggleFavorite={() => onToggleFavorite(item)}
            onDelete={() => onDeleteItem(item.id)}
          />
        ))}
      </ul>
    </div>
  );
}
