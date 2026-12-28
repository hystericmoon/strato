import { useEffect, useRef, useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize, Minimize, X } from 'lucide-react';
import type { BoardLane, Item, Project } from '@strato/shared';
import { buildSlides, type Slide } from '../lib/slides';
import { ModalDialog } from './ModalDialog';

interface PresentDialogProps {
  project: Project;
  lanes: BoardLane[];
  getImageSrc: (item: Item) => string | null;
  onClose: () => void;
}

const BUTTON =
  'flex min-h-[44px] min-w-[44px] items-center justify-center gap-1.5 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-surface)] px-2.5 text-sm font-medium text-[var(--text-primary)] hover:bg-[var(--bg-hover)] aria-disabled:text-[var(--text-muted)] aria-disabled:opacity-60 aria-disabled:hover:bg-[var(--bg-surface)] sm:px-4 ui-transition';

function SlideView({
  slide,
  src,
  onImageError,
}: {
  slide: Slide;
  src: string | null;
  onImageError: (src: string) => void;
}) {
  if (slide.kind === 'cover') {
    return (
      <div className="m-auto w-full max-w-4xl text-center">
        <h2 className="text-[clamp(2rem,4vw+1rem,4rem)] font-bold leading-[1.1] tracking-tight text-balance [overflow-wrap:anywhere]">
          {slide.title}
        </h2>
        {slide.question && (
          <p className="mt-6 text-[clamp(1.125rem,1.2vw+0.9rem,1.875rem)] leading-snug text-[var(--text-secondary)] text-balance [overflow-wrap:anywhere]">
            {slide.question}
          </p>
        )}
      </div>
    );
  }

  const text = (
    <>
      <p className="inline-block rounded-full bg-[var(--accent-soft)] px-3 py-1 text-sm font-semibold text-[var(--accent-soft-fg)]">
        {slide.verdict}
      </p>
      <h2
        className={`mt-4 font-bold leading-[1.15] tracking-tight [overflow-wrap:anywhere] ${
          src ? 'text-[clamp(1.75rem,1.5vw+1.25rem,2.75rem)]' : 'text-[clamp(2rem,3.5vw+1rem,3.75rem)]'
        }`}
      >
        {slide.title}
      </h2>
      {slide.text && (
        <p
          className={`mt-5 whitespace-pre-line leading-normal text-[var(--text-secondary)] [overflow-wrap:anywhere] ${
            src ? 'text-[clamp(1.125rem,0.6vw+0.95rem,1.5rem)]' : 'text-[clamp(1.25rem,1.2vw+1rem,1.875rem)]'
          }`}
        >
          {slide.text}
        </p>
      )}
    </>
  );

  if (!src) return <div className="m-auto w-full max-w-4xl">{text}</div>;

  // Sizes in cqh are the slide area's height, so long text scrolls past a full-size image.
  return (
    <div className="grid w-full grid-cols-[minmax(0,1fr)] content-center gap-6 md:grid-cols-[minmax(0,1.8fr)_minmax(0,1fr)] md:gap-10">
      <div className="h-[max(180px,60cqh)] min-w-0 md:sticky md:top-0 md:h-[max(180px,calc(100cqh-4rem))] md:self-start">
        <img
          src={src}
          alt={slide.title}
          referrerPolicy="no-referrer"
          onError={() => onImageError(src)}
          className="h-full w-full object-contain"
        />
      </div>
      <div className="min-w-0 self-center">{text}</div>
    </div>
  );
}

/** A project's references one at a time, for showing to other people. */
export function PresentDialog({ project, lanes, getImageSrc, onClose }: PresentDialogProps) {
  const slides = buildSlides(project, lanes);
  const [position, setPosition] = useState(0);
  // The board can shrink underneath us (sync).
  const index = Math.min(position, slides.length - 1);
  const slide = slides[index];
  const first = index === 0;
  const last = index === slides.length - 1;

  const [announcement, setAnnouncement] = useState('');
  const [failed, setFailed] = useState<ReadonlySet<string>>(new Set());
  const [isFullScreen, setIsFullScreen] = useState(false);
  // A dialog element cannot go full screen itself, so its content does.
  const rootRef = useRef<HTMLDivElement>(null);
  const slideRef = useRef<HTMLDivElement>(null);
  const canFullScreen = typeof document !== 'undefined' && document.fullscreenEnabled;

  const imageOf = (s: Slide | undefined) => {
    const src = s?.kind === 'reference' ? getImageSrc(s.entry.item) : null;
    return src && !failed.has(src) ? src : null;
  };
  const src = imageOf(slide);
  const nextSrc = imageOf(slides[index + 1]);

  function go(to: number) {
    const target = Math.max(0, Math.min(to, slides.length - 1));
    if (target === index) return;
    setPosition(target);
    setAnnouncement(`Slide ${target + 1} of ${slides.length}: ${slides[target].title}`);
    slideRef.current?.scrollTo(0, 0);
  }
  const goRef = useRef(go);
  goRef.current = go;
  const indexRef = useRef(index);
  indexRef.current = index;
  const countRef = useRef(slides.length);
  countRef.current = slides.length;

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.altKey || e.ctrlKey || e.metaKey || e.shiftKey) return;
      // Space belongs to the focused button.
      if (e.key === ' ' && e.target instanceof Element && e.target.closest('button, a[href]')) return;
      let to: number;
      if (e.key === 'ArrowRight' || e.key === 'PageDown' || e.key === ' ') to = indexRef.current + 1;
      else if (e.key === 'ArrowLeft' || e.key === 'PageUp') to = indexRef.current - 1;
      else if (e.key === 'Home') to = 0;
      else if (e.key === 'End') to = countRef.current - 1;
      else return;
      e.preventDefault();
      goRef.current(to);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);

  useEffect(() => {
    const onChange = () => setIsFullScreen(document.fullscreenElement !== null);
    onChange();
    document.addEventListener('fullscreenchange', onChange);
    return () => {
      document.removeEventListener('fullscreenchange', onChange);
      if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    };
  }, []);

  useEffect(() => {
    if (!nextSrc) return;
    const image = new Image();
    image.referrerPolicy = 'no-referrer';
    image.src = nextSrc;
  }, [nextSrc]);

  function toggleFullScreen() {
    // Refusal (permissions policy, no user gesture) leaves the presentation as it is.
    void (document.fullscreenElement ? document.exitFullscreen() : rootRef.current?.requestFullscreen())?.catch(
      () => {},
    );
  }

  return (
    <ModalDialog
      onClose={onClose}
      label={`Present ${project.name}`}
      className="m-0 h-dvh max-h-none w-full max-w-none overflow-hidden border-0 bg-[var(--bg-canvas)]"
    >
      <div ref={rootRef} className="flex h-full flex-col bg-[var(--bg-canvas)] text-[var(--text-primary)]">
        <div
          ref={slideRef}
          role="region"
          aria-label="Slide"
          tabIndex={0}
          className="studio-scroll min-h-0 flex-1 overflow-y-auto [container-type:size] focus-visible:-outline-offset-2"
        >
          <div
            key={slide.id}
            className="flex min-h-full p-4 transition-opacity duration-200 motion-reduce:transition-none md:p-8 starting:opacity-0"
          >
            <SlideView
              slide={slide}
              src={src}
              onImageError={(broken) => setFailed((set) => new Set(set).add(broken))}
            />
          </div>
        </div>

        <p aria-live="polite" className="sr-only">
          {announcement}
        </p>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2 pt-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] sm:px-4">
          <div className="flex items-center gap-2">
            <button
              type="button"
              aria-disabled={first}
              onClick={() => go(index - 1)}
              className={BUTTON}
            >
              <ChevronLeft className="h-5 w-5" aria-hidden="true" />
              <span className="max-sm:sr-only">Previous</span>
            </button>
            <p className="min-w-[4.5rem] text-center text-sm tabular-nums text-[var(--text-secondary)]">
              {index + 1} of {slides.length}
            </p>
            <button
              type="button"
              data-autofocus
              aria-disabled={last}
              onClick={() => go(index + 1)}
              className={BUTTON}
            >
              <span className="max-sm:sr-only">Next</span>
              <ChevronRight className="h-5 w-5" aria-hidden="true" />
            </button>
          </div>
          <div className="ml-auto flex items-center gap-2">
            {canFullScreen && (
              <button type="button" aria-pressed={isFullScreen} onClick={toggleFullScreen} className={BUTTON}>
                {isFullScreen ? (
                  <Minimize className="h-4 w-4" aria-hidden="true" />
                ) : (
                  <Maximize className="h-4 w-4" aria-hidden="true" />
                )}
                <span className="max-sm:sr-only">Full screen</span>
              </button>
            )}
            <button type="button" onClick={onClose} className={BUTTON}>
              <X className="h-4 w-4" aria-hidden="true" />
              <span className="max-sm:sr-only">Close</span>
            </button>
          </div>
        </div>
      </div>
    </ModalDialog>
  );
}
