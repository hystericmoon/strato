import { useEffect, useMemo, useRef, useState, type ClipboardEvent, type DragEvent, type FormEvent } from 'react';
import {
  AlertTriangle,
  FileText,
  Heart,
  Image as ImageIcon,
  Link2,
  Loader2,
  RefreshCw,
  Upload,
  X,
} from 'lucide-react';
import type {
  Collection,
  CreateItemInput,
  Item,
  ItemType,
  ScrapedMetadata,
} from '../types/models';
import {
  findDuplicateItem,
  getDomain,
  isSafeDisplayUrl,
  isValidHttpUrl,
  normalizeUrl,
} from '../utils/url';
import { parseTagsInput } from '../utils/collections';
import {
  compressImageClientSide,
  formatBytes,
  type CompressedImageResult,
} from '../utils/imageCompress';

interface CaptureDialogProps {
  open: boolean;
  initialTab?: ItemType;
  initialPastedFile?: File | null;
  defaultCollectionId: string | null;
  collections: Collection[];
  existingItems: Item[];
  onClose: () => void;
  onInspectExisting: (item: Item) => void;
  onUploadImage: (compressed: CompressedImageResult) => Promise<string>;
  onCreateItem: (input: CreateItemInput) => Promise<Item>;
}

export function CaptureDialog({
  open,
  initialTab = 'link',
  initialPastedFile = null,
  defaultCollectionId,
  collections,
  existingItems,
  onClose,
  onInspectExisting,
  onUploadImage,
  onCreateItem,
}: CaptureDialogProps) {
  const [activeTab, setActiveTab] = useState<ItemType>(initialTab);
  const [rawUrl, setRawUrl] = useState('');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  const [collectionId, setCollectionId] = useState<string>(defaultCollectionId ?? '');
  const [tagsText, setTagsText] = useState('');
  const [isFavorite, setIsFavorite] = useState(false);

  const [scraping, setScraping] = useState(false);
  const [scrapeNote, setScrapeNote] = useState<string | null>(null);
  const [lastScrapedUrl, setLastScrapedUrl] = useState('');

  const [compressing, setCompressing] = useState(false);
  const [compressedImage, setCompressedImage] = useState<CompressedImageResult | null>(null);
  const [dragActive, setDragActive] = useState(false);

  const [saving, setSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Reset form when dialog opens
  useEffect(() => {
    if (!open) return;
    setActiveTab(initialPastedFile ? 'image' : initialTab);
    setRawUrl('');
    setTitle('');
    setDescription('');
    setCoverImageUrl(null);
    setCollectionId(defaultCollectionId ?? '');
    setTagsText('');
    setIsFavorite(false);
    setScraping(false);
    setScrapeNote(null);
    setLastScrapedUrl('');
    setCompressedImage(null);
    setErrorMessage(null);
    setSaving(false);
  }, [open, initialTab, initialPastedFile, defaultCollectionId]);

  // Process globally pasted image if passed in
  useEffect(() => {
    if (open && initialPastedFile) {
      void handleImageFile(initialPastedFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPastedFile]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [open, onClose]);

  const normalizedUrl = useMemo(() => normalizeUrl(rawUrl), [rawUrl]);
  const utmStripped = useMemo(() => {
    if (!rawUrl.trim()) return false;
    return /utm_/i.test(rawUrl) && normalizedUrl !== rawUrl.trim();
  }, [rawUrl, normalizedUrl]);

  const duplicateItem = useMemo(() => {
    if (activeTab !== 'link' || !normalizedUrl) return null;
    return findDuplicateItem(existingItems, normalizedUrl);
  }, [activeTab, existingItems, normalizedUrl]);

  async function runScrape(targetRawUrl?: string) {
    const candidate = normalizeUrl(targetRawUrl ?? rawUrl);
    if (!candidate || !isValidHttpUrl(candidate)) {
      setScrapeNote('Enter a valid http(s) URL to fetch metadata.');
      return;
    }

    setScraping(true);
    setScrapeNote(null);
    setErrorMessage(null);

    try {
      const response = await fetch(`/api/scrape?url=${encodeURIComponent(candidate)}`);
      const payload = (await response.json()) as ScrapedMetadata & { error?: string };
      if (!response.ok) {
        throw new Error(payload.error || 'Could not retrieve metadata for this URL.');
      }

      setLastScrapedUrl(candidate);
      if (payload.title && !title.trim()) {
        setTitle(payload.title);
      } else if (payload.title) {
        setTitle(payload.title);
      }
      if (payload.description) {
        setDescription(payload.description);
      }
      if (payload.cover_image_url && isSafeDisplayUrl(payload.cover_image_url)) {
        setCoverImageUrl(payload.cover_image_url);
      }
      setScrapeNote('Metadata fetched from page.');
    } catch (err) {
      setScrapeNote(
        err instanceof Error
          ? `${err.message} You can still enter details manually.`
          : 'Could not auto-fetch metadata. You can enter details manually.'
      );
      if (!title.trim()) {
        setTitle(getDomain(candidate) || candidate);
      }
    } finally {
      setScraping(false);
    }
  }

  async function handleImageFile(file: File | Blob) {
    setErrorMessage(null);
    setCompressing(true);
    try {
      const result = await compressImageClientSide(file);
      setCompressedImage(result);
      if (!title.trim()) {
        const cleanStem = result.fileName.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ');
        setTitle(cleanStem.charAt(0).toUpperCase() + cleanStem.slice(1));
      }
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to compress image.');
    } finally {
      setCompressing(false);
    }
  }

  function handlePasteInDialog(e: ClipboardEvent<HTMLDivElement>) {
    const items = e.clipboardData?.items;
    if (!items) return;
    for (const entry of Array.from(items)) {
      if (entry.type.startsWith('image/')) {
        const blob = entry.getAsFile();
        if (blob) {
          e.preventDefault();
          setActiveTab('image');
          void handleImageFile(blob);
          return;
        }
      }
    }
  }

  function handleDrop(e: DragEvent<HTMLDivElement>) {
    e.preventDefault();
    setDragActive(false);
    const file = e.dataTransfer.files?.[0];
    if (file && file.type.startsWith('image/')) {
      void handleImageFile(file);
    } else {
      setErrorMessage('Please drop a valid image file (PNG, JPEG, WebP, or GIF).');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);

    const parsedTags = parseTagsInput(tagsText);
    const targetCollectionId = collectionId || null;

    if (activeTab === 'link') {
      if (!rawUrl.trim() || !isValidHttpUrl(rawUrl)) {
        setErrorMessage('Enter a valid URL (for example, https://m3.material.io).');
        return;
      }
      const cleanUrl = normalizeUrl(rawUrl);
      const finalTitle = title.trim() || getDomain(cleanUrl) || cleanUrl;

      setSaving(true);
      try {
        await onCreateItem({
          type: 'link',
          collection_id: targetCollectionId,
          url: cleanUrl,
          title: finalTitle,
          description: description.trim() || null,
          cover_image_url: coverImageUrl && isSafeDisplayUrl(coverImageUrl) ? coverImageUrl : null,
          tags: parsedTags,
          is_favorite: isFavorite,
        });
        onClose();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to save bookmark.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (activeTab === 'image') {
      if (!compressedImage) {
        setErrorMessage('Select, drop, or paste an image first.');
        return;
      }
      const finalTitle = title.trim() || compressedImage.fileName.replace(/\.[^.]+$/, '');

      setSaving(true);
      try {
        const uploadedUrl = await onUploadImage(compressedImage);
        await onCreateItem({
          type: 'image',
          collection_id: targetCollectionId,
          url: null,
          title: finalTitle,
          description: description.trim() || null,
          cover_image_url: uploadedUrl,
          tags: parsedTags,
          is_favorite: isFavorite,
        });
        onClose();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to upload image.');
      } finally {
        setSaving(false);
      }
      return;
    }

    // Note tab
    if (!title.trim()) {
      setErrorMessage('Enter a title for your note.');
      return;
    }

    setSaving(true);
    try {
      await onCreateItem({
        type: 'note',
        collection_id: targetCollectionId,
        url: null,
        title: title.trim(),
        description: description.trim() || null,
        cover_image_url: null,
        tags: parsedTags,
        is_favorite: isFavorite,
      });
      onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      onPaste={handlePasteInDialog}
    >
      <button
        type="button"
        aria-label="Close capture dialog"
        onClick={onClose}
        className="fixed inset-0 bg-[var(--md-sys-color-scrim)] cursor-default"
      />

      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="capture-dialog-title"
        className="relative z-10 w-full max-w-xl max-h-[90vh] overflow-y-auto m3-scroll rounded-[28px] bg-[var(--md-sys-color-surface-container-high)] text-[var(--md-sys-color-on-surface)] p-6 sm:p-7 shadow-[var(--md-sys-elevation-3)] border border-[var(--md-sys-color-outline-variant)]/50"
      >
        {/* Header */}
        <div className="flex items-center justify-between gap-4 mb-5">
          <div>
            <h2 id="capture-dialog-title" className="m3-headline-small">
              Capture item
            </h2>
            <p className="m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
              Save a bookmark URL, compressed image, or reference note.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close dialog"
            className="w-10 h-10 rounded-full flex items-center justify-center text-[var(--md-sys-color-on-surface-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)] m3-state-layer cursor-pointer shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        {/* M3 Segmented Mode Tabs */}
        <div
          role="tablist"
          aria-label="Capture type"
          className="grid grid-cols-3 rounded-full border border-[var(--md-sys-color-outline)] overflow-hidden mb-5"
        >
          {(
            [
              { id: 'link', label: 'Link', icon: Link2 },
              { id: 'image', label: 'Image', icon: ImageIcon },
              { id: 'note', label: 'Note', icon: FileText },
            ] as const
          ).map((tab, idx) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => {
                  setActiveTab(tab.id);
                  setErrorMessage(null);
                }}
                className={`h-10 inline-flex items-center justify-center gap-2 m3-label-large m3-state-layer cursor-pointer whitespace-nowrap ${
                  idx > 0 ? 'border-l border-[var(--md-sys-color-outline)]' : ''
                } ${
                  active
                    ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'bg-transparent text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* LINK TAB */}
          {activeTab === 'link' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="capture-url"
                  className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Bookmark URL
                </label>
                <div className="flex gap-2">
                  <input
                    id="capture-url"
                    type="url"
                    value={rawUrl}
                    onChange={(e) => setRawUrl(e.target.value)}
                    onBlur={() => {
                      const norm = normalizeUrl(rawUrl);
                      if (norm && norm !== lastScrapedUrl && isValidHttpUrl(norm) && !title.trim()) {
                        void runScrape(norm);
                      }
                    }}
                    placeholder="https://example.com/article?utm_source=..."
                    className="flex-1 h-11 px-3.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-outline)] m3-body-medium focus:border-[var(--md-sys-color-primary)]"
                  />
                  <button
                    type="button"
                    disabled={scraping || !rawUrl.trim()}
                    onClick={() => void runScrape()}
                    className="h-11 px-4 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] m3-label-large inline-flex items-center gap-1.5 hover:opacity-90 disabled:opacity-50 m3-state-layer cursor-pointer whitespace-nowrap shrink-0"
                  >
                    {scraping ? (
                      <Loader2 className="w-4 h-4 animate-spin" aria-hidden="true" />
                    ) : (
                      <RefreshCw className="w-4 h-4" aria-hidden="true" />
                    )}
                    <span>Fetch</span>
                  </button>
                </div>

                {utmStripped && (
                  <p
                    data-testid="utm-normalized-notice"
                    className="m3-body-small text-[var(--md-sys-color-primary)] font-mono-code break-all"
                  >
                    Cleaned URL: {normalizedUrl}
                  </p>
                )}

                {scrapeNote && (
                  <p className="m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
                    {scrapeNote}
                  </p>
                )}
              </div>

              {/* Duplicate Warning */}
              {duplicateItem && (
                <div
                  role="alert"
                  data-testid="duplicate-warning"
                  className="rounded-[12px] px-4 py-3 bg-[var(--md-sys-color-warning-container)] text-[var(--md-sys-color-on-warning-container)] flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="m3-body-small">
                      <p className="font-semibold">Duplicate URL detected</p>
                      <p className="truncate">Already saved as “{duplicateItem.title}”.</p>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onInspectExisting(duplicateItem);
                    }}
                    className="m3-label-medium underline shrink-0 cursor-pointer"
                  >
                    View
                  </button>
                </div>
              )}

              {/* Scraped Cover Image Preview */}
              {coverImageUrl && isSafeDisplayUrl(coverImageUrl) && (
                <div className="relative rounded-[14px] overflow-hidden bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline-variant)]">
                  <img
                    src={coverImageUrl}
                    alt="Fetched page preview"
                    referrerPolicy="no-referrer"
                    className="w-full max-h-44 object-cover block"
                    onError={() => setCoverImageUrl(null)}
                  />
                  <button
                    type="button"
                    onClick={() => setCoverImageUrl(null)}
                    aria-label="Remove cover preview"
                    className="absolute top-2 right-2 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center cursor-pointer"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}

          {/* IMAGE TAB */}
          {activeTab === 'image' && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`rounded-[16px] border-2 border-dashed p-5 text-center transition-colors ${
                  dragActive
                    ? 'border-[var(--md-sys-color-primary)] bg-[var(--md-sys-color-primary-container)]/30'
                    : 'border-[var(--md-sys-color-outline-variant)] bg-[var(--md-sys-color-surface-container-low)]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  aria-label="Choose image file"
                  className="sr-only"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) void handleImageFile(file);
                  }}
                />

                {compressing ? (
                  <div className="py-6 flex flex-col items-center gap-2 text-[var(--md-sys-color-on-surface-variant)]">
                    <Loader2 className="w-6 h-6 animate-spin text-[var(--md-sys-color-primary)]" />
                    <p className="m3-body-medium">Compressing image (max 1600px, 80% WebP/JPEG)...</p>
                  </div>
                ) : compressedImage ? (
                  <div className="space-y-3 text-left">
                    <div className="relative rounded-[12px] overflow-hidden bg-[var(--md-sys-color-surface-container-highest)]">
                      <img
                        src={compressedImage.dataUrl}
                        alt="Compressed upload preview"
                        className="w-full max-h-52 object-contain mx-auto block"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
                      <span className="font-mono-code tabular-nums">
                        {compressedImage.width}×{compressedImage.height} ·{' '}
                        {compressedImage.mimeType.replace('image/', '').toUpperCase()} ·{' '}
                        {formatBytes(compressedImage.originalBytes)} →{' '}
                        {formatBytes(compressedImage.compressedBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="m3-label-medium text-[var(--md-sys-color-primary)] hover:underline cursor-pointer"
                      >
                        Replace image
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-4 space-y-3">
                    <div className="w-11 h-11 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] flex items-center justify-center mx-auto">
                      <Upload className="w-5 h-5" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <p className="m3-title-small text-[var(--md-sys-color-on-surface)]">
                        Drop an image, choose a file, or press Ctrl+V to paste
                      </p>
                      <p className="m3-body-small text-[var(--md-sys-color-on-surface-variant)]">
                        Automatically resized to max 1600px and compressed to 80% WebP/JPEG before
                        uploading.
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      className="h-10 px-5 rounded-full bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)] m3-label-large hover:opacity-90 m3-state-layer cursor-pointer"
                    >
                      Choose image
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Shared Fields: Title, Description, Collection, Tags, Favorite */}
          <div className="space-y-1.5">
            <label
              htmlFor="capture-title"
              className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
            >
              Title
            </label>
            <input
              id="capture-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                activeTab === 'link'
                  ? 'Auto-filled from page title or enter manually'
                  : activeTab === 'image'
                    ? 'Give this visual reference a title'
                    : 'Note title'
              }
              className="w-full h-11 px-3.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-outline)] m3-body-medium focus:border-[var(--md-sys-color-primary)]"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="capture-description"
              className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
            >
              {activeTab === 'note' ? 'Note content' : 'Description'}
            </label>
            <textarea
              id="capture-description"
              rows={activeTab === 'note' ? 4 : 2}
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder={
                activeTab === 'note'
                  ? 'Write down design observations, quotes, or reminders...'
                  : 'Optional summary or visual note'
              }
              className="w-full px-3.5 py-2.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-outline)] m3-body-medium focus:border-[var(--md-sys-color-primary)] resize-y"
            />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="capture-collection"
                className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
              >
                Collection
              </label>
              <select
                id="capture-collection"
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

            <div className="space-y-1.5">
              <label
                htmlFor="capture-tags"
                className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
              >
                Tags (comma separated)
              </label>
              <input
                id="capture-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                placeholder="architecture, typography, m3"
                className="w-full h-11 px-3.5 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-outline)] m3-body-medium focus:border-[var(--md-sys-color-primary)]"
              />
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

          {/* Footer Actions */}
          <div className="pt-2 flex items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setIsFavorite((prev) => !prev)}
              aria-pressed={isFavorite}
              className={`h-10 px-4 rounded-full inline-flex items-center gap-2 m3-label-large border m3-state-layer cursor-pointer ${
                isFavorite
                  ? 'bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] border-transparent'
                  : 'bg-transparent text-[var(--md-sys-color-on-surface-variant)] border-[var(--md-sys-color-outline-variant)] hover:bg-[var(--md-sys-color-surface-container-highest)]'
              }`}
            >
              <Heart
                className={`w-4 h-4 ${isFavorite ? 'fill-current' : ''}`}
                aria-hidden="true"
              />
              <span>Favorite</span>
            </button>

            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-10 px-5 rounded-full text-[var(--md-sys-color-primary)] hover:bg-[var(--md-sys-color-primary-container)]/40 m3-label-large m3-state-layer cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || compressing}
                className="h-10 px-6 rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] m3-label-large hover:opacity-95 disabled:opacity-60 m3-state-layer cursor-pointer"
              >
                {saving ? 'Saving...' : 'Save item'}
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
