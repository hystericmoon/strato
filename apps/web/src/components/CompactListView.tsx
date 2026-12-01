import { useState } from 'react';
import { ExternalLink, FileText, Globe, Heart, Image as ImageIcon, Trash2 } from 'lucide-react';
import type { Collection, Item } from '../types/models';
import { getDomain, isSafeDisplayUrl } from '../utils/url';

interface CompactListViewProps {
  items: Item[];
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
  collectionName: string | null;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onDelete: () => void;
}

function CompactRow({
  item,
  collectionName,
  onSelect,
  onToggleFavorite,
  onDelete,
}: CompactRowProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeCover =
    !imgFailed && isSafeDisplayUrl(item.cover_image_url) ? item.cover_image_url : null;
  const safeHref = isSafeDisplayUrl(item.url) ? item.url : null;
  const domain = getDomain(item.url);

  return (
    <li
      data-testid="compact-list-row"
      className="group px-4 py-3 flex items-center gap-4 hover:bg-[var(--md-sys-color-surface-container-high)]/65 m3-state-layer"
    >
      {/* Thumbnail or Type Icon */}
      <button
        type="button"
        onClick={onSelect}
        aria-label={`Open ${item.title}`}
        className="w-12 h-10 rounded-[10px] overflow-hidden bg-[var(--md-sys-color-surface-container-high)] flex items-center justify-center shrink-0 cursor-pointer"
      >
        {safeCover ? (
          <img
            src={safeCover}
            alt=""
            referrerPolicy="no-referrer"
            loading="lazy"
            onError={() => setImgFailed(true)}
            className="w-full h-full object-cover"
          />
        ) : item.type === 'image' ? (
          <ImageIcon
            className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]"
            aria-hidden="true"
          />
        ) : item.type === 'note' ? (
          <FileText
            className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]"
            aria-hidden="true"
          />
        ) : (
          <Globe
            className="w-4 h-4 text-[var(--md-sys-color-on-surface-variant)]"
            aria-hidden="true"
          />
        )}
      </button>

      {/* Primary Text Column */}
      <div className="flex-1 min-w-0">
        <button
          type="button"
          onClick={onSelect}
          className="text-left max-w-full cursor-pointer block"
        >
          <p className="m3-title-small text-[var(--md-sys-color-on-surface)] truncate group-hover:text-[var(--md-sys-color-primary)] transition-colors">
            {item.title}
          </p>
        </button>

        <div className="flex items-center gap-1.5 m3-body-small text-[var(--md-sys-color-on-surface-variant)] min-w-0">
          {domain && <span className="font-mono-code shrink-0">{domain}</span>}
          {domain && item.description && (
            <span aria-hidden="true" className="shrink-0">
              ·
            </span>
          )}
          {item.description && <span className="truncate">{item.description}</span>}
        </div>
      </div>

      {/* Tags & Collection Metadata (Desktop) */}
      <div className="hidden xl:flex items-center gap-2 m3-body-small text-[var(--md-sys-color-on-surface-variant)] shrink-0">
        {collectionName && <span className="whitespace-nowrap">{collectionName}</span>}
        {collectionName && item.tags.length > 0 && <span aria-hidden="true">·</span>}
        {item.tags.length > 0 && (
          <span className="text-[var(--md-sys-color-primary)] whitespace-nowrap">
            {item.tags.slice(0, 2).map((t) => `#${t}`).join(' ')}
          </span>
        )}
      </div>

      {/* Date */}
      <span className="hidden sm:inline-block m3-body-small tabular-nums text-[var(--md-sys-color-on-surface-variant)] whitespace-nowrap shrink-0 w-24 text-right">
        {formatDate(item.created_at)}
      </span>

      {/* Inline Actions */}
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
          className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-state-layer cursor-pointer"
        >
          <Heart
            className={`w-4 h-4 ${
              item.is_favorite
                ? 'fill-[var(--md-sys-color-primary)] text-[var(--md-sys-color-primary)]'
                : ''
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
            className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-state-layer"
          >
            <ExternalLink className="w-4 h-4" aria-hidden="true" />
          </a>
        )}

        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${item.title}`}
          className="w-9 h-9 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-error-container)] hover:text-[var(--md-sys-color-on-error-container)] m3-state-layer cursor-pointer"
        >
          <Trash2 className="w-4 h-4" aria-hidden="true" />
        </button>
      </div>
    </li>
  );
}

export function CompactListView({
  items,
  collectionsById,
  onSelectItem,
  onToggleFavorite,
  onDeleteItem,
}: CompactListViewProps) {
  return (
    <div
      data-testid="compact-list"
      className="rounded-[16px] bg-[var(--md-sys-color-surface-container-low)] border border-[var(--md-sys-color-outline-variant)]/50 overflow-hidden"
    >
      <ul className="divide-y divide-[var(--md-sys-color-outline-variant)]/45">
        {items.map((item) => (
          <CompactRow
            key={item.id}
            item={item}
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
