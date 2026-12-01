import { useEffect, useState, type FormEvent } from 'react';
import { ExternalLink, Heart, Trash2, X } from 'lucide-react';
import type { Collection, Item, UpdateItemInput } from '../types/models';
import { getDomain, isSafeDisplayUrl } from '../utils/url';
import { parseTagsInput } from '../utils/collections';

interface ItemDetailDialogProps {
  item: Item | null;
  collections: Collection[];
  onClose: () => void;
  onUpdate: (itemId: string, patch: UpdateItemInput) => Promise<void>;
  onDelete: (itemId: string) => Promise<void>;
}

export function ItemDetailDialog({
  item,
  collections,
  onClose,
  onUpdate,
  onDelete,
}: ItemDetailDialogProps) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setDescription(item.description ?? '');
    setCollectionId(item.collection_id ?? '');
    setTagsText((item.tags ?? []).join(', '));
    setIsFavorite(item.is_favorite);
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const safeCover = isSafeDisplayUrl(item.cover_image_url) ? item.cover_image_url : null;
  const safeHref = isSafeDisplayUrl(item.url) ? item.url : null;
  const domain = getDomain(item.url);

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!item || !title.trim()) return;
    setSaving(true);
    try {
      await onUpdate(item.id, {
        title: title.trim(),
        description: description.trim() || null,
        collection_id: collectionId || null,
        tags: parseTagsInput(tagsText),
        is_favorite: isFavorite,
      });
      onClose();
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close item detail"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--md-sys-color-scrim)] cursor-default"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-detail-title"
        className="relative z-10 w-full max-w-4xl max-h-[90vh] overflow-y-auto m3-scroll rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] shadow-[var(--md-sys-elevation-3)] border border-[var(--md-sys-color-outline-variant)]/50 grid grid-cols-1 lg:grid-cols-12"
      >
        {safeCover && (
          <div className="lg:col-span-7 bg-[var(--md-sys-color-surface-container-lowest)] flex items-center justify-center p-4 lg:p-6 lg:rounded-l-[28px] overflow-hidden">
            <img
              src={safeCover}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] w-auto max-w-full rounded-[12px] object-contain"
            />
          </div>
        )}

        <div
          className={`${
            safeCover ? 'lg:col-span-5' : 'lg:col-span-12'
          } p-6 sm:p-7 flex flex-col justify-between gap-5`}
        >
          <div className="space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="m3-label-medium text-[var(--md-sys-color-on-surface-variant)] capitalize">
                  {item.type}
                  {domain ? ` · ${domain}` : ''}
                </p>
                <h2 id="item-detail-title" className="m3-title-large mt-0.5 break-words">
                  {item.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close detail dialog"
                className="w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-state-layer cursor-pointer shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-full bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] m3-label-large inline-flex items-center gap-2 hover:opacity-90 m3-state-layer max-w-full"
              >
                <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Open {domain || 'link'}</span>
              </a>
            )}

            <form id="item-edit-form" onSubmit={handleSave} className="space-y-3.5 pt-1">
              <div className="space-y-1">
                <label
                  htmlFor="detail-title"
                  className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Title
                </label>
                <input
                  id="detail-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-11 px-3.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] m3-body-medium focus:border-[var(--md-sys-color-primary)]"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="detail-description"
                  className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Description
                </label>
                <textarea
                  id="detail-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] m3-body-medium focus:border-[var(--md-sys-color-primary)] resize-y"
                />
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="detail-collection"
                  className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Collection
                </label>
                <select
                  id="detail-collection"
                  value={collectionId}
                  onChange={(e) => setCollectionId(e.target.value)}
                  className="w-full h-11 px-3 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] m3-body-medium focus:border-[var(--md-sys-color-primary)]"
                >
                  <option value="">Unsorted</option>
                  {collections.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1">
                <label
                  htmlFor="detail-tags"
                  className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Tags
                </label>
                <input
                  id="detail-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="design, architecture, color"
                  className="w-full h-11 px-3.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]/75 m3-body-medium focus:border-[var(--md-sys-color-primary)]"
                />
              </div>
            </form>
          </div>

          <div className="pt-4 border-t border-[var(--md-sys-color-outline-variant)]/60 flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setIsFavorite((prev) => !prev)}
                aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={isFavorite}
                className={`w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center m3-state-layer cursor-pointer ${
                  isFavorite
                    ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)]'
                    : 'text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onDelete(item.id);
                  onClose();
                }}
                aria-label={`Delete ${item.title}`}
                className="w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[var(--md-sys-color-error)] hover:bg-[var(--md-sys-color-error-container)] hover:text-[var(--md-sys-color-on-error-container)] m3-state-layer cursor-pointer"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="min-h-[44px] sm:min-h-[40px] px-4 rounded-full text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]/40 m3-label-large m3-state-layer cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="item-edit-form"
                disabled={saving}
                className="min-h-[44px] sm:min-h-[40px] px-5 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] m3-label-large hover:opacity-95 disabled:opacity-60 m3-state-layer cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
