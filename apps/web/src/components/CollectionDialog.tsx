import { useEffect, useState, type FormEvent } from 'react';
import { Check, X } from 'lucide-react';
import type { Collection, CreateCollectionInput } from '../types/models';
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
        className="fixed inset-0 bg-[var(--md-sys-color-scrim)] cursor-default"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="collection-dialog-title"
        className="relative z-10 w-full max-w-md rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] p-6 sm:p-7 shadow-[var(--md-sys-elevation-3)] border border-[var(--md-sys-color-outline-variant)]/50"
      >
        <div className="flex items-center justify-between gap-3 mb-5">
          <h2 id="collection-dialog-title" className="m3-headline-small">
            New collection
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-11 h-11 sm:w-10 sm:h-10 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-state-layer cursor-pointer"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          <div className="space-y-1.5">
            <label
              htmlFor="collection-name"
              className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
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
              className="w-full h-11 px-3.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]/75 m3-body-medium focus:border-[var(--md-sys-color-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="collection-parent"
              className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
            >
              Parent collection (optional)
            </label>
            <select
              id="collection-parent"
              value={parentId}
              onChange={(e) => setParentId(e.target.value)}
              className="w-full h-11 px-3 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] m3-body-medium focus:border-[var(--md-sys-color-primary)]"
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
            <span className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]">
              Icon
            </span>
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
                    className={`min-h-[44px] sm:min-h-[40px] rounded-[12px] flex items-center justify-center border m3-state-layer cursor-pointer ${
                      selected
                        ? 'bg-[var(--md-sys-color-secondary-container)] border-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-secondary-container)]'
                        : 'bg-[var(--md-sys-color-surface-container-lowest)] border-[var(--md-sys-color-outline-variant)] text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
                    }`}
                  >
                    <CollectionIcon name={opt.id} color={selected ? color : undefined} />
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-2">
            <span className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]">
              Accent color
            </span>
            <div className="flex items-center gap-2.5 flex-wrap" role="radiogroup" aria-label="Collection color">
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
                    className="w-10 h-10 sm:w-8 sm:h-8 rounded-full flex items-center justify-center text-white cursor-pointer ring-offset-2 ring-offset-[var(--md-sys-color-surface-container-high)] hover:scale-105 m3-state-layer"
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
              className="rounded-[12px] px-4 py-3 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] m3-body-small"
            >
              {errorMessage}
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              className="min-h-[44px] sm:min-h-[40px] px-5 rounded-full text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]/40 m3-label-large m3-state-layer cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="min-h-[44px] sm:min-h-[40px] px-6 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] m3-label-large hover:opacity-95 disabled:opacity-60 m3-state-layer cursor-pointer"
            >
              {saving ? 'Creating...' : 'Create'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
