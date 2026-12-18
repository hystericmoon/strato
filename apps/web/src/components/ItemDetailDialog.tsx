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
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setTitle(item.title);
    setDescription(item.description ?? '');
    setCollectionId(item.collection_id ?? '');
    setTagsText((item.tags ?? []).join(', '));
    setIsFavorite(item.is_favorite);
    setSaving(false);
    setDeleting(false);
    setErrorMessage(null);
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
    if (!item) return;
    if (!title.trim()) {
      setErrorMessage('Enter a title before saving.');
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      await onUpdate(item.id, {
        title: title.trim(),
        description: description.trim() || null,
        collection_id: collectionId || null,
        tags: parseTagsInput(tagsText),
        is_favorite: isFavorite,
      });
      onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save item changes.'
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleDelete() {
    if (!item || deleting) return;
    setDeleting(true);
    setErrorMessage(null);
    try {
      await onDelete(item.id);
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete item.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close item detail"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--scrim)] !cursor-default"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="item-detail-title"
        className="relative z-10 w-full max-w-4xl max-h-[90vh] overflow-y-auto studio-scroll rounded-2xl bg-[var(--bg-surface)] text-[var(--text-primary)] shadow-[var(--shadow-elevated)] border border-[var(--border-subtle)] grid grid-cols-1 lg:grid-cols-12"
      >
        {safeCover && (
          <div className="lg:col-span-7 bg-[var(--bg-subtle)] border-b lg:border-b-0 lg:border-r border-[var(--border-subtle)] flex items-center justify-center p-4 lg:p-6 lg:rounded-l-2xl overflow-hidden">
            <img
              src={safeCover}
              alt={item.title}
              referrerPolicy="no-referrer"
              className="max-h-[68vh] w-auto max-w-full rounded-xl object-contain border border-[var(--border-subtle)]"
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
                <p className="font-mono-code text-xs text-[var(--text-muted)] capitalize">
                  {item.type}
                  {domain ? ` · ${domain}` : ''}
                </p>
                <h2 id="item-detail-title" className="studio-heading-md mt-1 break-words">
                  {item.title}
                </h2>
              </div>
              <button
                type="button"
                onClick={onClose}
                aria-label="Close detail dialog"
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition shrink-0"
              >
                <X className="w-5 h-5" aria-hidden="true" />
              </button>
            </div>

            {safeHref && (
              <a
                href={safeHref}
                target="_blank"
                rel="noopener noreferrer"
                className="min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-2 hover:bg-[var(--bg-hover)] ui-transition max-w-full"
              >
                <ExternalLink className="w-4 h-4 shrink-0" aria-hidden="true" />
                <span className="truncate">Open {domain || 'link'}</span>
              </a>
            )}

            <form id="item-edit-form" onSubmit={handleSave} className="space-y-3.5 pt-1">
              <div className="space-y-1.5">
                <label
                  htmlFor="detail-title"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Title
                </label>
                <input
                  id="detail-title"
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] ui-transition"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="detail-description"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Description
                </label>
                <textarea
                  id="detail-description"
                  rows={3}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] resize-y ui-transition"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="detail-collection"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Collection
                </label>
                <select
                  id="detail-collection"
                  value={collectionId}
                  onChange={(e) => setCollectionId(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] ui-transition"
                >
                  <option value="">Unsorted</option>
                  {collections.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="detail-tags"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Tags
                </label>
                <input
                  id="detail-tags"
                  type="text"
                  value={tagsText}
                  onChange={(e) => setTagsText(e.target.value)}
                  placeholder="design, architecture, color"
                  className="w-full h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
                />
              </div>
              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg px-3.5 py-2.5 bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm"
                >
                  {errorMessage}
                </div>
              )}
            </form>
          </div>

          <div className="pt-4 border-t border-[var(--border-subtle)] flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => setIsFavorite((prev) => !prev)}
                aria-label={isFavorite ? 'Remove from favorites' : 'Add to favorites'}
                aria-pressed={isFavorite}
                className={`w-11 h-11 sm:w-9 sm:h-9 rounded-lg border flex items-center justify-center disabled:opacity-55 ui-transition ${
                  isFavorite
                    ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] border-[var(--accent)]/40'
                    : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                }`}
              >
                <Heart
                  className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`}
                  aria-hidden="true"
                />
              </button>
              <button
                type="button"
                disabled={saving || deleting}
                onClick={() => void handleDelete()}
                aria-label={`Delete ${item.title}`}
                className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg border border-[var(--border-subtle)] flex items-center justify-center text-[var(--danger-fg)] hover:bg-[var(--danger-bg)] hover:text-[var(--danger-text)] disabled:opacity-55 ui-transition"
              >
                <Trash2 className="w-4 h-4" aria-hidden="true" />
              </button>
            </div>

            <div className="flex items-center gap-2">
              <button
                type="button"
                disabled={saving || deleting}
                onClick={onClose}
                className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] text-sm font-medium disabled:opacity-55 ui-transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                form="item-edit-form"
                disabled={saving || deleting}
                className="min-h-[44px] sm:min-h-[38px] px-5 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium disabled:opacity-55 ui-transition"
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
