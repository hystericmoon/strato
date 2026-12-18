import { useEffect, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import type { Collection } from '@strato/shared';
import type { CreateCollectionInput } from '../types/ui';
import {
  COLLECTION_COLOR_OPTIONS,
  COLLECTION_ICON_OPTIONS,
  CollectionIcon,
} from './CollectionIcon';

interface CollectionDialogProps {
  open: boolean;
  collections: Collection[];
  defaultParentId?: string | null;
  onClose: () => void;
  onCreateCollection: (input: CreateCollectionInput) => Promise<Collection>;
}

export function CollectionDialog({
  open,
  collections,
  defaultParentId = null,
  onClose,
  onCreateCollection,
}: CollectionDialogProps) {
  const [name, setName] = useState('');
  const [parentId, setParentId] = useState<string>(defaultParentId ?? '');
  const [icon, setIcon] = useState<string>('folder');
  const [color, setColor] = useState<string>(COLLECTION_COLOR_OPTIONS[0].hex);
  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  useEffect(() => {
    if (!open) return;
    setName('');
    setParentId(defaultParentId ?? '');
    setIcon('folder');
    setColor(COLLECTION_COLOR_OPTIONS[0].hex);
    setSaving(false);
    setErrorMessage(null);
  }, [open, defaultParentId]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    if (!name.trim()) {
      setErrorMessage('Enter a collection name.');
      return;
    }

    setSaving(true);
    try {
      await onCreateCollection({
        name: name.trim(),
        parent_id: parentId || null,
        icon,
        color,
      });
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to create collection.');
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <button
        type="button"
        aria-label="Close new collection dialog"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--scrim)] !cursor-default"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="collection-dialog-title"
        className="relative z-10 w-full max-w-md rounded-2xl bg-[var(--bg-surface)] text-[var(--text-primary)] p-6 sm:p-7 shadow-[var(--shadow-elevated)] border border-[var(--border-subtle)]"
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="collection-dialog-title" className="studio-heading-md">
            New collection
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="collection-name"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Collection name
            </label>
            <input
              id="collection-name"
              type="text"
              autoFocus
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g. Print Monographs"
              className="w-full h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="collection-parent"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              Parent collection (optional)
            </label>
            <select
              id="collection-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] ui-transition"
            >
              <option value="">None (top-level collection)</option>
              {collections.map((col) => (
                <option key={col.id} value={col.id}>
                  {col.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-[var(--text-primary)]">Icon</span>
            <div className="grid grid-cols-5 gap-2" role="radiogroup" aria-label="Collection icon">
              {COLLECTION_ICON_OPTIONS.map((opt) => {
                const selected = icon === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={opt.label}
                    onClick={() => setIcon(opt.id)}
                    className={`min-h-[44px] sm:min-h-[38px] rounded-lg flex items-center justify-center border ui-transition ${
                      selected
                        ? 'bg-[var(--bg-subtle)] border-[var(--accent)] text-[var(--text-primary)]'
                        : 'bg-[var(--bg-surface)] border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)]'
                    }`}
                  >
                    <CollectionIcon name={opt.id} color={selected ? color : undefined} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block text-sm font-medium text-[var(--text-primary)]">
              Accent color
            </span>
            <div
              className="flex items-center gap-2.5 flex-wrap"
              role="radiogroup"
              aria-label="Collection color"
            >
              {COLLECTION_COLOR_OPTIONS.map((swatch) => {
                const selected = color === swatch.hex;
                return (
                  <button
                    key={swatch.hex}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    aria-label={swatch.label}
                    onClick={() => setColor(swatch.hex)}
                    style={{ backgroundColor: swatch.hex }}
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white ring-offset-2 ring-offset-[var(--bg-surface)] hover:scale-105 ui-transition"
                  >
                    {selected && <Check className="w-4 h-4" aria-hidden="true" />}
                  </button>
                );
              })}
            </div>
          </div>

          {errorMessage && (
            <div
              role="alert"
              className="rounded-lg px-3.5 py-2.5 bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm"
            >
              {errorMessage}
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] text-sm font-medium ui-transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] sm:min-h-[38px] px-5 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium disabled:opacity-55 ui-transition"
            >
              {saving ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
