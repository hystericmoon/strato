import { useEffect, useRef, useState, type FormEvent } from 'react';
import { ExternalLink, Heart, Trash2, X } from 'lucide-react';
import {
  getDomain,
  isSafeDisplayUrl,
  parseTagsInput,
  ITEM_NOTE_MAX_LENGTH,
  SAVE_COPY,
  VERDICTS,
  type Collection,
  type Item,
  type Project,
  type ProjectItem,
  type VerdictId,
} from '@strato/shared';
import type { UpdateItemInput } from '../types/ui';
import { useMountedRef } from '../hooks/useMountedRef';
import { ModalDialog } from './ModalDialog';
import { DetailFindFields } from './DetailFindFields';
import { findDraftChanges, findPatch, initialFindDraft, type FindDraft } from '../lib/findSave';

interface ItemDetailDialogProps {
  item: Item | null;
  imageSrc: string | null;
  collections: Collection[];
  onClose: () => void;
  onUpdate: (itemId: string, patch: UpdateItemInput) => Promise<void>;
  onDelete: (itemId: string) => Promise<void>;
  /** With no projects there is nothing to show. */
  projects?: Project[];
  links?: ProjectItem[];
  /** Null takes the reference off that board. */
  onSetVerdict?: (projectId: string, itemId: string, verdict: VerdictId | null) => Promise<void>;
}

export function ItemDetailDialog({
  item,
  imageSrc,
  collections,
  onClose,
  onUpdate,
  onDelete,
  projects = [],
  links = [],
  onSetVerdict,
}: ItemDetailDialogProps) {
  const [title, setTitle] = useState('');
  const [note, setNote] = useState('');
  const [description, setDescription] = useState('');
  const [collectionId, setCollectionId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);
  const [findDraft, setFindDraft] = useState<FindDraft>({ patterns: [], platform: null });
  /** Only the projects the user changed; the rest follow the board. */
  const [verdictEdits, setVerdictEdits] = useState<Record<string, VerdictId | ''>>({});
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [titleInvalid, setTitleInvalid] = useState(false);
  const titleRef = useRef<HTMLInputElement>(null);
  const mounted = useMountedRef();

  useEffect(() => {
    if (!item) return;
    setTitleInvalid(false);
    setTitle(item.title);
    setNote(item.note ?? '');
    setDescription(item.description ?? '');
    setCollectionId(item.collection_id ?? '');
    setTagsText((item.tags ?? []).join(', '));
    setIsFavorite(item.is_favorite);
    setFindDraft(initialFindDraft(item));
    setVerdictEdits({});
    setSaving(false);
    setDeleting(false);
    setErrorMessage(null);
  }, [item]);

  if (!item) return null;

  const safeCover = imageSrc;
  const safeHref = isSafeDisplayUrl(item.url) ? item.url : null;
  const domain = getDomain(item.url);
  // An untouched suggestion is not an edit.
  const findChanged = findDraftChanges(item, findDraft);
  const verdictOf = (projectId: string): VerdictId | '' =>
    (links.find((l) => l.project_id === projectId && l.item_id === item.id && !l.deleted_at)
      ?.verdict as VerdictId | undefined) ?? '';
  const verdictChanges = Object.entries(verdictEdits).filter(
    ([projectId, verdict]) => verdict !== verdictOf(projectId)
  );
  const dirty =
    verdictChanges.length > 0 ||
    title !== item.title ||
    note !== (item.note ?? '') ||
    description !== (item.description ?? '') ||
    collectionId !== (item.collection_id ?? '') ||
    tagsText !== (item.tags ?? []).join(', ') ||
    isFavorite !== item.is_favorite ||
    findChanged.patterns ||
    findChanged.platform;

  async function handleSave(e: FormEvent) {
    e.preventDefault();
    if (!item) return;
    setTitleInvalid(false);
    if (!title.trim()) {
      setErrorMessage('Enter a title before saving.');
      setTitleInvalid(true);
      titleRef.current?.focus();
      return;
    }
    setSaving(true);
    setErrorMessage(null);
    try {
      await onUpdate(item.id, {
        title: title.trim(),
        note: note.trim() || null,
        description: description.trim() || null,
        collection_id: collectionId || null,
        tags: parseTagsInput(tagsText),
        is_favorite: isFavorite,
        ...findPatch(item, findDraft),
      });
      for (const [projectId, verdict] of verdictChanges) {
        await onSetVerdict?.(projectId, item.id, verdict || null);
      }
      if (mounted.current) onClose();
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Unable to save your changes.'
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
      if (mounted.current) onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Unable to delete reference.');
    } finally {
      setDeleting(false);
    }
  }

  return (
    <ModalDialog
      onClose={onClose}
      dirty={dirty}
      labelledBy="item-detail-title"
      className="m-auto w-[calc(100%-2rem)] max-w-4xl rounded-2xl bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] border border-[var(--border-subtle)] max-h-[90dvh] overflow-y-auto studio-scroll"
    >
      <div className="grid grid-cols-1 lg:grid-cols-12">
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
                aria-label="Close reference detail"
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
                <span className="sr-only"> (opens in new tab)</span>
              </a>
            )}

            <form id="item-edit-form" onSubmit={handleSave} className="space-y-3.5 pt-1">
              <div className="space-y-1.5">
                <label
                  htmlFor="detail-title"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  {SAVE_COPY.title}
                </label>
                <input
                  ref={titleRef}
                  id="detail-title"
                  type="text"
                  required
                  aria-invalid={titleInvalid ? true : undefined}
                  aria-describedby={titleInvalid ? 'detail-error' : undefined}
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] ui-transition"
                />
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="detail-note"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  {SAVE_COPY.note}
                </label>
                <textarea
                  id="detail-note"
                  rows={2}
                  maxLength={ITEM_NOTE_MAX_LENGTH}
                  value={note}
                  onChange={(e) => setNote(e.target.value)}
                  className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] resize-y ui-transition"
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
                  {SAVE_COPY.collection}
                </label>
                <select
                  id="detail-collection"
                  value={collectionId}
                  onChange={(e) => setCollectionId(e.target.value)}
                  className="w-full h-11 sm:h-10 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] ui-transition"
                >
                  <option value="">{SAVE_COPY.inbox}</option>
                  {collections.map((col) => (
                    <option key={col.id} value={col.id}>
                      {col.name}
                    </option>
                  ))}
                </select>
              </div>

              {projects.length > 0 && onSetVerdict && (
                <fieldset className="space-y-2 min-w-0">
                  <legend className="block text-sm font-medium text-[var(--text-primary)] mb-1.5">
                    Projects
                  </legend>
                  {projects.map((project) => (
                    <div key={project.id} className="flex flex-wrap items-center justify-between gap-2">
                      <label
                        htmlFor={`detail-project-${project.id}`}
                        className="text-sm text-[var(--text-secondary)] min-w-0 flex-1 break-words"
                      >
                        {project.name}
                      </label>
                      <select
                        id={`detail-project-${project.id}`}
                        value={verdictEdits[project.id] ?? verdictOf(project.id)}
                        onChange={(e) =>
                          setVerdictEdits((prev) => ({
                            ...prev,
                            [project.id]: e.target.value as VerdictId | '',
                          }))
                        }
                        className="h-11 sm:h-10 px-3 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] ui-transition"
                      >
                        <option value="">Not on this board</option>
                        {VERDICTS.map((v) => (
                          <option key={v.id} value={v.id}>
                            {v.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  ))}
                </fieldset>
              )}

              <div className="space-y-1.5">
                <label
                  htmlFor="detail-tags"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  {SAVE_COPY.tags}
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
              <DetailFindFields item={item} draft={findDraft} onChange={setFindDraft} />

              {errorMessage && (
                <div
                  id="detail-error"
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
                aria-label="Favorite"
                title="Favorite"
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
                {saving ? SAVE_COPY.saving : 'Save changes'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
