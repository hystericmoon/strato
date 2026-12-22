import { useState } from 'react';
import { focusAfterRemoval } from '../lib/focus';
import { ExternalLink, FileText, Globe, Heart, Image as ImageIcon, Trash2 } from 'lucide-react';
import { getDomain, isSafeDisplayUrl, type Collection, type Item, SAVE_COPY } from '@strato/shared';

interface MasonryGridProps {
  items: Item[];
  getImageSrc: (item: Item) => string | null;
  collectionsById: Map<string, Collection>;
  onSelectItem: (item: Item) => void;
  onToggleFavorite: (item: Item) => void;
  onDeleteItem: (itemId: string) => void;
  onTagClick?: (tag: string) => void;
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

function getTypeLabel(type: Item['type']): string {
  if (type === 'link') return 'Link';
  if (type === 'image') return 'Image';
  return 'Note';
}

interface ShowcaseCardProps {
  item: Item;
  imageSrc: string | null;
  collectionName: string | null;
  onSelect: () => void;
  onToggleFavorite: () => void;
  onDelete: () => void;
  onTagClick?: (tag: string) => void;
}

function ShowcaseCard({
  item,
  imageSrc,
  collectionName,
  onSelect,
  onToggleFavorite,
  onDelete,
  onTagClick,
}: ShowcaseCardProps) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const safeCoverUrl =
    imageSrc && failedSrc !== imageSrc ? imageSrc : null;
  const safeHref = isSafeDisplayUrl(item.url) ? item.url : null;
  const domain = getDomain(item.url);

  const badgeChar = (domain || item.title || 'S').charAt(0).toUpperCase();

  const actionLabelBase = item.title;
  // The user's own words beat scraped ones.
  const snippet = item.note || item.description;

  return (
    <article
      data-testid="moodboard-card"
      className="group relative flex-1 rounded-xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] hover:border-[var(--border-strong)] has-[[data-item-open]:focus-visible]:border-[var(--accent)] shadow-[var(--shadow-card)] overflow-hidden flex flex-col ui-transition"
    >
      <div className="relative aspect-[16/10] bg-[var(--bg-subtle)] border-b border-[var(--border-subtle)] overflow-hidden">
        {safeCoverUrl ? (
          <img
            src={safeCoverUrl}
            alt={item.title}
            width={640}
            height={400}
            referrerPolicy="no-referrer"
            loading="lazy"
            decoding="async"
            onError={() => setFailedSrc(imageSrc)}
            className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-[1.02]"
          />
        ) : item.type === 'image' ? (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[var(--text-secondary)] px-4">
            <ImageIcon className="w-6 h-6 text-[var(--text-muted)]" aria-hidden="true" />
            <span className="text-xs font-medium truncate max-w-full" aria-hidden="true">
              {item.title}
            </span>
          </div>
        ) : (
          <div className="w-full h-full p-4 flex flex-col justify-between text-left bg-[var(--bg-subtle)] group-hover:bg-[var(--bg-hover)]/60 ui-transition">
            <div className="flex items-center gap-2 text-xs text-[var(--text-muted)] font-mono-code pr-20 truncate">
              {item.type === 'link' ? (
                <Globe className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              ) : (
                <FileText className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              )}
              <span className="truncate">{domain || 'Personal note'}</span>
            </div>
            <div className="space-y-1.5 my-auto pt-2">
              {/* The title is exposed once, as the card heading below. */}
              <p
                aria-hidden="true"
                className="text-sm font-semibold text-[var(--text-primary)] line-clamp-2 leading-snug"
              >
                {item.title}
              </p>
              {snippet && (
                <p className="text-xs text-[var(--text-secondary)] line-clamp-3 leading-relaxed">
                  {snippet}
                </p>
              )}
            </div>
          </div>
        )}
      </div>

      <div className="p-3.5 flex-1 flex flex-col justify-between gap-2.5">
        <div className="space-y-1.5">
          <div className="flex items-start justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <span
                aria-hidden="true"
                className="w-6 h-6 rounded-md bg-[var(--bg-subtle)] border border-[var(--border-subtle)] text-[11px] font-mono-code font-medium text-[var(--text-secondary)] flex items-center justify-center shrink-0"
              >
                {badgeChar}
              </span>
              <h2 className="studio-title text-[0.9375rem] text-[var(--text-primary)] min-w-0 flex-1">
                {/* Stretched button: the ::after covers the whole card so the card is one tab stop. */}
                <button
                  type="button"
                  data-item-open={item.id}
                  onClick={onSelect}
                  className="block w-full min-h-6 text-left truncate group-hover:text-[var(--accent)] ui-transition after:absolute after:inset-0 after:content-['']"
                >
                  {item.title}
                </button>
              </h2>
            </div>

            <span className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] border border-[var(--border-subtle)] font-mono-code text-[11px] text-[var(--text-secondary)] shrink-0">
              {getTypeLabel(item.type)}
            </span>
          </div>

          {safeCoverUrl && snippet && (
            <p className="text-xs text-[var(--text-secondary)] line-clamp-2 leading-relaxed">
              {snippet}
            </p>
          )}
        </div>

        <div className="space-y-1.5 pt-0.5">
          <div className="flex items-center justify-between gap-2 text-xs text-[var(--text-muted)]">
            <div className="flex items-center gap-1.5 min-w-0 truncate">
              {domain && <span className="font-mono-code truncate">{domain}</span>}
              {domain && collectionName && <span aria-hidden="true">·</span>}
              {collectionName && <span className="truncate">{collectionName}</span>}
              {!domain && !collectionName && <span>{SAVE_COPY.inbox}</span>}
            </div>
            <span className="font-mono-code tabular-nums whitespace-nowrap shrink-0">
              {formatShortDate(item.created_at)}
            </span>
          </div>

          {item.tags.length > 0 && (
            <div className="relative z-10 flex flex-wrap items-center gap-1.5">
              {item.tags.slice(0, 3).map((tag) =>
                onTagClick ? (
                  <button
                    key={tag}
                    type="button"
                    onClick={() => onTagClick(tag)}
                    aria-label={`Filter by tag ${tag}`}
                    className="min-h-6 px-1.5 inline-flex items-center rounded bg-[var(--bg-subtle)] hover:bg-[var(--accent-soft)] text-[var(--accent)] text-[11px] font-medium ui-transition"
                  >
                    #{tag}
                  </button>
                ) : (
                  <span
                    key={tag}
                    className="px-1.5 py-0.5 rounded bg-[var(--bg-subtle)] text-[var(--accent)] text-[11px] font-medium"
                  >
                    #{tag}
                  </span>
                )
              )}
            </div>
          )}
        </div>
      </div>

      {/* Revealed on hover, on keyboard focus anywhere in the card, and always for touch. */}
      <div className="absolute top-2.5 right-2.5 z-10 flex items-center gap-1.5 max-sm:opacity-100 pointer-coarse:opacity-100 opacity-0 group-hover:opacity-100 group-focus-within:opacity-100 transition-opacity duration-150">
        <button
          type="button"
          onClick={onToggleFavorite}
          aria-label={`Favorite ${actionLabelBase}`}
          aria-pressed={item.is_favorite}
          className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center justify-center shadow-sm hover:border-[var(--border-strong)] ui-transition"
        >
          <Heart
            className={`w-3.5 h-3.5 ${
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
            aria-label={`Open ${actionLabelBase} website (opens in new tab)`}
            className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center justify-center shadow-sm hover:border-[var(--border-strong)] ui-transition"
          >
            <ExternalLink className="w-3.5 h-3.5" aria-hidden="true" />
          </a>
        )}

        <button
          type="button"
          onClick={onDelete}
          aria-label={`Delete ${actionLabelBase}`}
          className="w-11 h-11 sm:w-8 sm:h-8 rounded-lg bg-[var(--bg-surface)] text-[var(--text-secondary)] border border-[var(--border-subtle)] flex items-center justify-center shadow-sm hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] hover:border-[var(--danger-fg)]/40 ui-transition"
        >
          <Trash2 className="w-3.5 h-3.5" aria-hidden="true" />
        </button>
      </div>
    </article>
  );
}

export function MasonryGrid({
  items,
  getImageSrc,
  collectionsById,
  onSelectItem,
  onToggleFavorite,
  onDeleteItem,
  onTagClick,
}: MasonryGridProps) {
  return (
    <ul
      role="list"
      aria-label="Saved references"
      data-testid="masonry-grid"
      className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-5"
    >
      {items.map((item, index) => (
        <li key={item.id} className="min-w-0 flex flex-col">
          <ShowcaseCard
            item={item}
            imageSrc={getImageSrc(item)}
            collectionName={
              item.collection_id ? collectionsById.get(item.collection_id)?.name ?? null : null
            }
            onSelect={() => onSelectItem(item)}
            onToggleFavorite={() => onToggleFavorite(item)}
            onDelete={() => {
              focusAfterRemoval((items[index + 1] ?? items[index - 1])?.id);
              onDeleteItem(item.id);
            }}
            onTagClick={onTagClick}
          />
        </li>
      ))}
    </ul>
  );
}
