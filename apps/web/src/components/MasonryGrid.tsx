import { useState } from 'react';
import { ExternalLink, FileText, Globe, Heart, Image as ImageIcon, Trash2 } from 'lucide-react';
import type { Collection, Item } from '../types/models';
import { getDomain, isSafeDisplayUrl } from '../utils/url';

interface MasonryGridProps {
  items: Item[];
  collectionsById: Map<string, Collection>;
  onSelectItem: (item: Item) => void;
  onToggleFavorite: (item: Item) => void;
  onDeleteItem: (itemId: string) => void;
}

function formatShortDate(iso: string): string {
  try {
    return new Intl.DateTimeFormat('en-US', {
      month: 'short',
      day: 'numeric',
    }).format(new Date(iso));
  } catch {
    return '';
  }
}

interface MasonryCardProps {
  item: Item;
  collectionName: string | null;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onDelete: () => void;
}

function MasonryCard({
  item,
  collectionName,
  onSelect,
  onToggleFavorite,
  onDelete,
}: MasonryCardProps) {
  const [imgFailed, setImgFailed] = useState(false);
  const safeCoverUrl =
    !imgFailed && isSafeDisplayUrl(item.cover_image_url) ? item.cover_image_url : null;
  const safeHref = isSafeDisplayUrl(item.url) ? item.url : null;
  const domain = getDomain(item.url);

  return (
    <article
      data-testid="moodboard-card"
      className="break-inside-avoid mb-5 group rounded-[16px] bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container)] overflow-hidden border border-[var(--md-sys-color-outline-variant)]/45 m3-state-layer flex flex-col"
    >
      {/* Visual Media Cover */}
      {safeCoverUrl ? (
        <div className="relative overflow-hidden bg-[var(--md-sys-color-surface-container-high)]">
          <button
            type="button"
            onClick={onSelect}
            aria-label={`Open ${item.title}`}
            className="block w-full text-left cursor-pointer focus-visible:outline-offset-[-2px]"
          >
            <img
              src={safeCoverUrl}
              alt={item.title}
              referrerPolicy="no-referrer"
              loading="lazy"
              onError={() => setImgFailed(true)}
              className="w-full h-auto block object-cover transition-transform duration-300 group-hover:scale-[1.02]"
            />
          </button>

          {/* Subtle Floating Quick Actions over media */}
          <div className="absolute top-2.5 right-2.5 flex items-center gap-1.5 opacity-95 sm:opacity-0 sm:group-hover:opacity-100 sm:focus-within:opacity-100 transition-opacity duration-150">
            <button
              type="button"
              onClick={onToggleFavorite}
              aria-label={
                item.is_favorite
                  ? `Remove ${item.title} from favorites`
                  : `Add ${item.title} to favorites`
              }
              aria-pressed={item.is_favorite}
              className="w-9 h-9 rounded-full bg-[var(--md-sys-color-surface-container-lowest)]/90 text-[var(--md-sys-color-on-surface)] backdrop-blur-sm flex items-center justify-center shadow-sm hover:scale-105 m3-state-layer cursor-pointer"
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
                className="w-9 h-9 rounded-full bg-[var(--md-sys-color-surface-container-lowest)]/90 text-[var(--md-sys-color-on-surface)] backdrop-blur-sm flex items-center justify-center shadow-sm hover:scale-105 m3-state-layer"
              >
                <ExternalLink className="w-4 h-4" aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      ) : item.type === 'image' ? (
        <button
          type="button"
          onClick={onSelect}
          aria-label={`Open ${item.title}`}
          className="w-full aspect-[4/3] bg-[var(--md-sys-color-surface-container-high)] flex flex-col items-center justify-center gap-2 text-[var(--md-sys-color-on-surface-variant)] cursor-pointer"
        >
          <ImageIcon className="w-7 h-7 opacity-60" aria-hidden="true" />
          <span className="m3-label-medium px-4 text-center truncate max-w-full">
            {item.title}
          </span>
        </button>
      ) : null}

      {/* Card Body */}
      <div className="p-4 space-y-2.5">
        <div className="flex items-start justify-between gap-2">
          <button
            type="button"
            onClick={onSelect}
            className="text-left flex-1 min-w-0 cursor-pointer"
          >
            <h3 className="m3-title-medium text-[var(--md-sys-color-on-surface)] leading-snug group-hover:text-[var(--md-sys-color-primary)] transition-colors">
              {item.title}
            </h3>
          </button>

          {!safeCoverUrl && (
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
                className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-state-layer cursor-pointer"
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
                  className="w-8 h-8 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-high)] m3-state-layer"
                >
                  <ExternalLink className="w-4 h-4" aria-hidden="true" />
                </a>
              )}
            </div>
          )}
        </div>

        {item.description && (
          <p
            className={`m3-body-medium text-[var(--md-sys-color-on-surface-variant)] ${
              item.type === 'note' ? 'line-clamp-5' : 'line-clamp-2'
            }`}
          >
            {item.description}
          </p>
        )}

        {/* Clean Unboxed Metadata Footer (Zero-Pill Discipline) */}
        <div className="pt-1 flex items-end justify-between gap-2">
          <div className="min-w-0 flex-1 space-y-1">
            <div className="flex flex-wrap items-center gap-x-1.5 gap-y-0.5 m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
              {item.type === 'link' && domain && (
                <span className="inline-flex items-center gap-1 font-mono-code max-w-full truncate">
                  <Globe className="w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
                  <span className="truncate">{domain}</span>
                </span>
              )}
              {item.type === 'note' && (
                <span className="inline-flex items-center gap-1">
                  <FileText className="w-3 h-3 shrink-0 opacity-70" aria-hidden="true" />
                  <span>Note</span>
                </span>
              )}
              {item.type === 'image' && <span>Image</span>}

              {collectionName && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="truncate max-w-[140px]">{collectionName}</span>
                </>
              )}

              <span aria-hidden="true">·</span>
              <span className="tabular-nums whitespace-nowrap">
                {formatShortDate(item.created_at)}
              </span>
            </div>

            {item.tags.length > 0 && (
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 m3-body-small text-[var(--md-sys-color-primary)]">
                {item.tags.slice(0, 4).map((tag) => (
                  <span key={tag}>#{tag}</span>
                ))}
              </div>
            )}
          </div>

          <button
            type="button"
            onClick={onDelete}
            aria-label={`Delete ${item.title}`}
            className="w-7 h-7 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] opacity-0 group-hover:opacity-100 focus-visible:opacity-100 hover:bg-[var(--md-sys-color-error-container)] hover:text-[var(--md-sys-color-on-error-container)] m3-state-layer cursor-pointer shrink-0"
          >
            <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
          </button>
        </div>
      </div>
    </article>
  );
}

export function MasonryGrid({
  items,
  collectionsById,
  onSelectItem,
  onToggleFavorite,
  onDeleteItem,
}: MasonryGridProps) {
  return (
    <div
      data-testid="masonry-grid"
      className="columns-1 sm:columns-2 xl:columns-3 2xl:columns-4 gap-5"
    >
      {items.map((item) => (
        <MasonryCard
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
    </div>
  );
}
