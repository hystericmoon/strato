import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type DragEvent,
  type FormEvent,
  type KeyboardEvent,
} from 'react';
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
import {
  compressImageClientSide,
  type ColorFamily,
  findDuplicateItem,
  formatBytes,
  getDomain,
  isSafeDisplayUrl,
  isValidHttpUrl,
  normalizeUrl,
  parseTagsInput,
  ITEM_NOTE_MAX_LENGTH,
  SAVE_COPY,
  type Collection,
  type CompressedImageResult,
  type Item,
  type ItemType,
  type ScrapeResult,
} from '@strato/shared';
import type { CreateItemInput } from '../types/ui';
import { useMountedRef } from '../hooks/useMountedRef';
import { ModalDialog } from './ModalDialog';
import { cleanColors, colorsFromImage } from '../lib/itemColors';

type FieldError = 'url' | 'title' | 'image' | null;

const CAPTURE_TABS = [
  { id: 'link', label: 'Link', icon: Link2 },
  { id: 'image', label: 'Image', icon: ImageIcon },
  { id: 'note', label: 'Note', icon: FileText },
] as const;

interface CaptureDialogProps {
  open: boolean;
  initialTab?: ItemType;
  initialPastedFile?: File | null;
  defaultCollectionId: string | null;
  collections: Collection[];
  existingItems: Item[];
  onClose: () => void;
  onInspectExisting: (item: Item) => void;
  /** Uploads to the private bucket; resolves to the object path (`media_path`). */
  onUploadImage: (compressed: CompressedImageResult) => Promise<string>;
  onScrape: (url: string) => Promise<ScrapeResult>;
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
  onScrape,
  onCreateItem,
}: CaptureDialogProps) {
  const [activeTab, setActiveTab] = useState<ItemType>(initialTab);
  const [rawUrl, setRawUrl] = useState('');
  const [title, setTitle] = useState('');
  // The Note tab's body and the Link tab's scraped summary are separate, so a fetch never fills a note.
  const [noteBody, setNoteBody] = useState('');
  const [pageSummary, setPageSummary] = useState('');
  const [summaryOpen, setSummaryOpen] = useState(false);
  const summaryTyped = useRef(false);
  /** `items.note`: why the user is saving a link or image. */
  const [note, setNote] = useState('');
  const [coverImageUrl, setCoverImageUrl] = useState<string | null>(null);
  /** Colours the scrape reported, and for which image. */
  const scrapedColors = useRef<{ imageUrl: string; colors: ColorFamily[] } | null>(null);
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
  const [errorField, setErrorField] = useState<FieldError>(null);

  // A save that finishes after this dialog was dismissed must not close a newer one.
  const mounted = useMountedRef();
  const fileInputRef = useRef<HTMLInputElement>(null);
  const urlRef = useRef<HTMLInputElement>(null);
  const titleRef = useRef<HTMLInputElement>(null);
  const chooseImageRef = useRef<HTMLButtonElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  function fail(message: string, field: FieldError) {
    setErrorMessage(message);
    setErrorField(field);
    // Move focus to the field the message is about.
    const target =
      field === 'url' ? urlRef.current : field === 'title' ? titleRef.current : chooseImageRef.current;
    target?.focus();
  }

  function selectTab(tab: ItemType) {
    // A summary the user typed is shown again when they come back to it.
    if (summaryTyped.current) setSummaryOpen(true);
    setActiveTab(tab);
    setErrorMessage(null);
    setErrorField(null);
  }

  function handleTabKeyDown(e: KeyboardEvent<HTMLButtonElement>, index: number) {
    const keys: Record<string, number> = {
      ArrowRight: (index + 1) % CAPTURE_TABS.length,
      ArrowLeft: (index - 1 + CAPTURE_TABS.length) % CAPTURE_TABS.length,
      Home: 0,
      End: CAPTURE_TABS.length - 1,
    };
    const next = keys[e.key];
    if (next === undefined) return;
    e.preventDefault();
    const tab = CAPTURE_TABS[next];
    selectTab(tab.id);
    tabRefs.current[tab.id]?.focus();
  }

  useEffect(() => {
    if (!open) return;
    setActiveTab(initialPastedFile ? 'image' : initialTab);
    setRawUrl('');
    setTitle('');
    setNoteBody('');
    setPageSummary('');
    setSummaryOpen(false);
    summaryTyped.current = false;
    setNote('');
    scrapedColors.current = null;
    setCoverImageUrl(null);
    setCollectionId(defaultCollectionId ?? '');
    setTagsText('');
    setIsFavorite(false);
    setScraping(false);
    setScrapeNote(null);
    setLastScrapedUrl('');
    setCompressedImage(null);
    setErrorMessage(null);
    setErrorField(null);
    setSaving(false);
  }, [open, initialTab, initialPastedFile, defaultCollectionId]);

  useEffect(() => {
    if (open && initialPastedFile) {
      void handleImageFile(initialPastedFile);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, initialPastedFile]);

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
      const payload = await onScrape(candidate);

      setLastScrapedUrl(candidate);
      if (payload.title) {
        setTitle(payload.title);
      }
      if (payload.description && !summaryTyped.current) {
        setPageSummary(payload.description);
      }
      if (payload.image_url && isSafeDisplayUrl(payload.image_url)) {
        setCoverImageUrl(payload.image_url);
        const colors = cleanColors(payload.colors);
        scrapedColors.current = colors ? { imageUrl: payload.image_url, colors } : null;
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

  function handlePasteInDialog(e: ClipboardEvent<HTMLDialogElement>) {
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
      setErrorMessage('Drop a valid image file (PNG, JPEG, WebP, or GIF).');
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setErrorField(null);

    const parsedTags = parseTagsInput(tagsText);
    const targetCollectionId = collectionId || null;

    if (activeTab === 'link') {
      if (!rawUrl.trim() || !isValidHttpUrl(rawUrl)) {
        fail('Enter a valid URL (for example, https://21st.dev).', 'url');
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
          description: pageSummary.trim() || null,
          note: note.trim() || null,
          image_url: coverImageUrl && isSafeDisplayUrl(coverImageUrl) ? coverImageUrl : null,
          colors:
            scrapedColors.current && scrapedColors.current.imageUrl === coverImageUrl
              ? scrapedColors.current.colors
              : null,
          media_path: null,
          tags: parsedTags,
          is_favorite: isFavorite,
        });
        if (mounted.current) onClose();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to save reference.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (activeTab === 'image') {
      if (!compressedImage) {
        fail('Select, drop, or paste an image first.', 'image');
        return;
      }
      const finalTitle = title.trim() || compressedImage.fileName.replace(/\.[^.]+$/, '');

      setSaving(true);
      try {
        const colors = await colorsFromImage(compressedImage.dataUrl);
        const mediaPath = await onUploadImage(compressedImage);
        await onCreateItem({
          type: 'image',
          collection_id: targetCollectionId,
          url: null,
          title: finalTitle,
          description: null,
          note: note.trim() || null,
          image_url: null,
          media_path: mediaPath,
          colors,
          tags: parsedTags,
          is_favorite: isFavorite,
        });
        if (mounted.current) onClose();
      } catch (err) {
        setErrorMessage(err instanceof Error ? err.message : 'Failed to upload image.');
      } finally {
        setSaving(false);
      }
      return;
    }

    if (!title.trim()) {
      fail('Enter a title for your note.', 'title');
      return;
    }

    setSaving(true);
    try {
      await onCreateItem({
        type: 'note',
        collection_id: targetCollectionId,
        url: null,
        title: title.trim(),
        description: noteBody.trim() || null,
        note: null,
        image_url: null,
        media_path: null,
        tags: parsedTags,
        is_favorite: isFavorite,
      });
      if (mounted.current) onClose();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Failed to save note.');
    } finally {
      setSaving(false);
    }
  }

  if (!open) return null;

  const dirty =
    rawUrl !== '' ||
    title !== '' ||
    noteBody !== '' ||
    pageSummary !== '' ||
    note !== '' ||
    tagsText !== '' ||
    isFavorite ||
    collectionId !== (defaultCollectionId ?? '') ||
    compressing ||
    compressedImage !== null;

  return (
    <ModalDialog
      onClose={onClose}
      dirty={dirty}
      labelledBy="capture-dialog-title"
      onPaste={handlePasteInDialog}
      className="m-auto w-[calc(100%-2rem)] max-w-xl rounded-2xl bg-[var(--bg-surface)] shadow-[var(--shadow-elevated)] border border-[var(--border-subtle)] max-h-[90dvh] overflow-y-auto studio-scroll"
    >
      <div className="p-6 sm:p-7">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 id="capture-dialog-title" className="studio-heading-md">
              {SAVE_COPY.heading}
            </h2>
            <p className="text-sm text-[var(--text-secondary)] mt-0.5">
              Save a link, an image or a note.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close save dialog"
            className="w-11 h-11 sm:w-9 sm:h-9 rounded-lg flex items-center justify-center text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] ui-transition shrink-0"
          >
            <X className="w-5 h-5" aria-hidden="true" />
          </button>
        </div>

        <div
          role="tablist"
          aria-label="Reference type"
          className="grid grid-cols-3 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] gap-1 mb-5"
        >
          {CAPTURE_TABS.map((tab, index) => {
            const Icon = tab.icon;
            const active = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`capture-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={active}
                aria-controls="capture-panel"
                tabIndex={active ? 0 : -1}
                onKeyDown={(e) => handleTabKeyDown(e, index)}
                onClick={() => selectTab(tab.id)}
                className={`min-h-[44px] sm:min-h-[36px] rounded-md inline-flex items-center justify-center gap-2 text-sm font-medium ui-transition whitespace-nowrap ${
                  active
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-xs font-semibold'
                    : 'border border-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)]'
                }`}
              >
                <Icon className="w-4 h-4" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <div id="capture-panel" role="tabpanel" aria-labelledby={`capture-tab-${activeTab}`}>
        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {activeTab === 'link' && (
            <div className="space-y-3">
              <div className="space-y-1.5">
                <label
                  htmlFor="capture-url"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Link URL
                </label>
                <div className="flex gap-2">
                  <input
                    ref={urlRef}
                    id="capture-url"
                    type="url"
                    data-autofocus={activeTab === 'link' ? true : undefined}
                    autoComplete="off"
                    spellCheck={false}
                    aria-invalid={errorField === 'url' ? true : undefined}
                    aria-describedby={errorField === 'url' ? 'capture-error' : undefined}
                    value={rawUrl}
                    onChange={(e) => setRawUrl(e.target.value)}
                    onBlur={() => {
                      const norm = normalizeUrl(rawUrl);
                      if (norm && norm !== lastScrapedUrl && isValidHttpUrl(norm) && !title.trim()) {
                        void runScrape(norm);
                      }
                    }}
                    placeholder="https://example.com/article"
                    className="flex-1 min-w-0 h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
                  />
                  <button
                    type="button"
                    disabled={scraping || !rawUrl.trim()}
                    onClick={() => void runScrape()}
                    className="min-h-[44px] sm:min-h-[40px] px-4 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-1.5 hover:bg-[var(--bg-hover)] disabled:opacity-50 ui-transition whitespace-nowrap shrink-0"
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
                    className="text-xs text-[var(--accent)] font-mono-code break-all"
                  >
                    Cleaned URL: {normalizedUrl}
                  </p>
                )}

                <p role="status" className="text-xs text-[var(--text-secondary)] empty:hidden">
                  {scrapeNote}
                </p>
              </div>

              {duplicateItem && (
                <div
                  role="alert"
                  data-testid="duplicate-warning"
                  className="rounded-lg px-3.5 py-2.5 bg-[var(--warning-bg)] border border-[var(--warning-border)]/40 text-[var(--warning-text)] flex items-start justify-between gap-3"
                >
                  <div className="flex items-start gap-2.5 min-w-0">
                    <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" aria-hidden="true" />
                    <div className="text-xs">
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
                    className="min-h-6 px-1 text-xs font-semibold underline shrink-0"
                  >
                    View
                  </button>
                </div>
              )}

              {coverImageUrl && isSafeDisplayUrl(coverImageUrl) && (
                <div className="relative rounded-xl overflow-hidden bg-[var(--bg-subtle)] border border-[var(--border-subtle)]">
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
                    className="absolute top-2 right-2 w-10 h-10 sm:w-8 sm:h-8 rounded-lg bg-[var(--bg-surface)]/95 text-[var(--text-primary)] border border-[var(--border-subtle)] flex items-center justify-center shadow-sm"
                  >
                    <X className="w-4 h-4" aria-hidden="true" />
                  </button>
                </div>
              )}
            </div>
          )}

          {activeTab === 'image' && (
            <div className="space-y-3">
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragActive(true);
                }}
                onDragLeave={() => setDragActive(false)}
                onDrop={handleDrop}
                className={`rounded-xl border border-dashed p-5 text-center ui-transition ${
                  dragActive
                    ? 'border-[var(--accent)] bg-[var(--accent-soft)]/50'
                    : 'border-[var(--border-input)] bg-[var(--bg-subtle)]'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  tabIndex={-1}
                  aria-hidden="true"
                  hidden
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    e.currentTarget.value = '';
                    if (file) void handleImageFile(file);
                  }}
                />

                {compressing ? (
                  <div
                    role="status"
                    className="py-6 flex flex-col items-center gap-2 text-[var(--text-secondary)]"
                  >
                    <Loader2
                      className="w-5 h-5 animate-spin text-[var(--accent)]"
                      aria-hidden="true"
                    />
                    <p className="text-sm">Compressing image (max 1600px, 80% WebP/JPEG)...</p>
                  </div>
                ) : compressedImage ? (
                  <div className="space-y-3 text-left">
                    <div className="relative rounded-lg overflow-hidden bg-[var(--bg-surface)] border border-[var(--border-subtle)]">
                      <img
                        src={compressedImage.dataUrl}
                        alt="Compressed upload preview"
                        className="w-full max-h-52 object-contain mx-auto block"
                      />
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                      <span className="font-mono-code tabular-nums">
                        {compressedImage.width}×{compressedImage.height} ·{' '}
                        {compressedImage.mimeType.replace('image/', '').toUpperCase()} ·{' '}
                        {formatBytes(compressedImage.originalBytes)} →{' '}
                        {formatBytes(compressedImage.compressedBytes)}
                      </span>
                      <button
                        type="button"
                        onClick={() => fileInputRef.current?.click()}
                        className="min-h-6 px-1 font-medium text-[var(--accent)] hover:underline"
                      >
                        Replace image
                      </button>
                    </div>
                  </div>
                ) : (
                  <div className="py-4 space-y-3">
                    <div className="w-10 h-10 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-primary)] flex items-center justify-center mx-auto">
                      <Upload className="w-4 h-4" aria-hidden="true" />
                    </div>
                    <div className="space-y-1">
                      <p className="text-sm font-medium text-[var(--text-primary)]">
                        Drop an image, choose a file, or press Ctrl+V to paste
                      </p>
                      <p className="text-xs text-[var(--text-secondary)]">
                        Resized to max 1600px and compressed to 80% WebP/JPEG before upload.
                      </p>
                    </div>
                    <button
                      ref={chooseImageRef}
                      type="button"
                      onClick={() => fileInputRef.current?.click()}
                      aria-describedby={errorField === 'image' ? 'capture-error' : undefined}
                      className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] text-[var(--text-primary)] text-sm font-medium hover:bg-[var(--bg-hover)] ui-transition"
                    >
                      Choose image
                    </button>
                  </div>
                )}
              </div>
            </div>
          )}

          {activeTab === 'note' && (
            <div className="space-y-1.5">
              <label
                htmlFor="capture-description"
                className="block text-sm font-medium text-[var(--text-primary)]"
              >
                Note content
              </label>
              <textarea
                id="capture-description"
                rows={4}
                data-autofocus
                value={noteBody}
                onChange={(e) => setNoteBody(e.target.value)}
                placeholder="Write down design observations, quotes, or reminders..."
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] resize-y ui-transition"
              />
            </div>
          )}

          <div className="space-y-1.5">
            <label
              htmlFor="capture-title"
              className="block text-sm font-medium text-[var(--text-primary)]"
            >
              {SAVE_COPY.title}
            </label>
            <input
              ref={titleRef}
              id="capture-title"
              type="text"
              aria-invalid={errorField === 'title' ? true : undefined}
              aria-describedby={errorField === 'title' ? 'capture-error' : undefined}
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder={
                activeTab === 'link'
                  ? 'Auto-filled from page title or enter manually'
                  : activeTab === 'image'
                    ? 'Give this visual reference a title'
                    : 'Note title'
              }
              className="w-full h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
            />
          </div>

          {activeTab !== 'note' && (
            <div className="space-y-1.5">
              <label
                htmlFor="capture-why"
                className="block text-sm font-medium text-[var(--text-primary)]"
              >
                {SAVE_COPY.note}
              </label>
              <textarea
                id="capture-why"
                rows={2}
                maxLength={ITEM_NOTE_MAX_LENGTH}
                value={note}
                onChange={(e) => setNote(e.target.value)}
                className="w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] resize-y ui-transition"
              />
            </div>
          )}

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <label
                htmlFor="capture-collection"
                className="block text-sm font-medium text-[var(--text-primary)]"
              >
                {SAVE_COPY.collection}
              </label>
              <select
                id="capture-collection"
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

            <div className="space-y-1.5">
              <label
                htmlFor="capture-tags"
                className="block text-sm font-medium text-[var(--text-primary)]"
              >
                {SAVE_COPY.tags}
              </label>
              <input
                id="capture-tags"
                type="text"
                value={tagsText}
                onChange={(e) => setTagsText(e.target.value)}
                aria-describedby="capture-tags-hint"
                placeholder="architecture, typography, layout"
                className="w-full h-11 sm:h-10 px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
              />
              <p id="capture-tags-hint" className="text-xs text-[var(--text-secondary)]">
                {SAVE_COPY.tagsHint}
              </p>
            </div>
          </div>

          {activeTab === 'link' && (
            <details
              open={summaryOpen}
              onToggle={(e) => setSummaryOpen(e.currentTarget.open)}
            >
              <summary className="min-h-6 py-1 cursor-pointer select-none text-sm font-medium text-[var(--text-secondary)] hover:text-[var(--text-primary)]">
                Page summary
              </summary>
              <textarea
                id="capture-summary"
                aria-label="Page summary"
                rows={3}
                value={pageSummary}
                onChange={(e) => {
                  summaryTyped.current = true;
                  setPageSummary(e.target.value);
                }}
                className="mt-1.5 w-full px-3.5 py-2.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] resize-y ui-transition"
              />
            </details>
          )}

          {errorMessage && (
            <div
              id="capture-error"
              role="alert"
              className="rounded-lg px-3.5 py-2.5 bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm"
            >
              {errorMessage}
            </div>
          )}

          <div className="pt-3 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setIsFavorite((prev) => !prev)}
              aria-pressed={isFavorite}
              className={`min-h-[44px] sm:min-h-[38px] px-3.5 rounded-lg inline-flex items-center gap-2 text-sm font-medium border ui-transition ${
                isFavorite
                  ? 'bg-[var(--accent-soft)] text-[var(--accent-soft-fg)] border-[var(--accent)]/40'
                  : 'bg-[var(--bg-surface)] text-[var(--text-secondary)] border-[var(--border-subtle)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)]'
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
                className="min-h-[44px] sm:min-h-[38px] px-4 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-subtle)] text-[var(--text-secondary)] hover:bg-[var(--bg-subtle)] hover:text-[var(--text-primary)] text-sm font-medium ui-transition"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving || compressing}
                className="min-h-[44px] sm:min-h-[38px] px-5 rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium disabled:opacity-55 ui-transition"
              >
                {saving ? SAVE_COPY.saving : SAVE_COPY.save}
              </button>
            </div>
          </div>
        </form>
        </div>
      </div>
    </ModalDialog>
  );
}
