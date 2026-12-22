/**
 * Fills `items.colors`: from an image in the browser, and for references saved before
 * colours existed (null = not analysed), a small quiet backfill.
 */
import {
  COLOR_FAMILIES,
  MAX_COLORS,
  computeScaledDimensions,
  dominantColors,
  isSafeDisplayUrl,
  type ColorFamily,
  type Item,
  type ScrapeResult,
} from '@strato/shared';

const SAMPLE_SIZE = 96;
const LOAD_TIMEOUT_MS = 15_000;

/** A scrape answer as the column takes it, or null when there is nothing to write. */
export function cleanColors(value: unknown): ColorFamily[] | null {
  if (!Array.isArray(value)) return null;
  return [...new Set(value)]
    .filter((c): c is ColorFamily => (COLOR_FAMILIES as readonly unknown[]).includes(c))
    .slice(0, MAX_COLORS);
}

/** Colour families of an image the canvas may read (data URL or CORS-enabled URL); null on failure. */
export function colorsFromImage(src: string): Promise<ColorFamily[] | null> {
  return new Promise((resolve) => {
    const img = new Image();
    const done = (colors: ColorFamily[] | null) => {
      clearTimeout(timer);
      img.onload = img.onerror = null;
      resolve(colors);
    };
    const timer = setTimeout(() => done(null), LOAD_TIMEOUT_MS);
    img.onload = () => {
      try {
        const { width, height } = computeScaledDimensions(img.naturalWidth, img.naturalHeight, SAMPLE_SIZE);
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d', { willReadFrequently: true });
        if (!ctx) return done(null);
        ctx.drawImage(img, 0, 0, width, height);
        done(dominantColors(ctx.getImageData(0, 0, width, height).data));
      } catch {
        done(null);
      }
    };
    img.onerror = () => done(null);
    img.crossOrigin = 'anonymous';
    img.referrerPolicy = 'no-referrer';
    img.src = src;
  });
}

export const BACKFILL_LIMIT = 20;
/** The scrape function allows 30 calls a minute, shared with saving. */
export const SCRAPE_PAUSE_MS = 2500;

/** What one signed-in visit remembers, so nothing is tried twice. */
export interface BackfillSession {
  attempted: Set<string>;
  stopped: boolean;
  /** The deployed scrape function predates `colors`. */
  linksOff: boolean;
  lastScrapeAt: number | null;
  answered: boolean;
}

export const createBackfillSession = (): BackfillSession => ({
  attempted: new Set(),
  stopped: false,
  linksOff: false,
  lastScrapeAt: null,
  answered: false,
});

export interface BackfillDeps {
  items: () => readonly Item[];
  /** Resolves once the tab is visible and online, or the signal aborts. */
  whenReady: (signal: AbortSignal) => Promise<void>;
  sleep: (ms: number, signal: AbortSignal) => Promise<void>;
  now: () => number;
  analyseStored: (mediaPath: string) => Promise<ColorFamily[] | null>;
  /** Rejects with `{ status }` when the function answers with an error. */
  scrape: (url: string) => Promise<ScrapeResult>;
  /** Writes only while `colors` is still null. Rejects with `{ status }`. */
  save: (itemId: string, colors: ColorFamily[]) => Promise<void>;
}

/** The newest reference that still needs analysing. */
export function nextCandidate(items: readonly Item[], session: BackfillSession): Item | null {
  let best: Item | null = null;
  for (const item of items) {
    if (item.deleted_at || item.colors !== null || session.attempted.has(item.id)) continue;
    if (!item.media_path && (session.linksOff || !isSafeDisplayUrl(item.image_url))) continue;
    if (!best || Date.parse(item.created_at) > Date.parse(best.created_at)) best = item;
  }
  return best;
}

const stopsBackfill = (error: unknown) =>
  [401, 403, 429].includes(Number((error as { status?: unknown } | null)?.status));

/** One reference at a time until done, out of budget, stopped or aborted. Never throws. */
export async function runBackfill(deps: BackfillDeps, session: BackfillSession, signal: AbortSignal): Promise<void> {
  while (!signal.aborted && !session.stopped && session.attempted.size < BACKFILL_LIMIT) {
    await deps.whenReady(signal);
    if (signal.aborted) return;
    const item = nextCandidate(deps.items(), session);
    if (!item) return;

    if (!item.media_path && session.lastScrapeAt !== null) {
      const wait = session.lastScrapeAt + SCRAPE_PAUSE_MS - deps.now();
      if (wait > 0) {
        await deps.sleep(wait, signal);
        continue; // The tab, the list or the signal may have changed meanwhile.
      }
    }

    session.attempted.add(item.id);
    try {
      let colors: ColorFamily[] | null;
      if (item.media_path) {
        colors = await deps.analyseStored(item.media_path);
      } else {
        session.lastScrapeAt = deps.now();
        const result = await deps.scrape(item.image_url!);
        if (!session.answered && !('colors' in result)) session.linksOff = true;
        session.answered = true;
        colors = cleanColors(result.colors);
      }
      if (signal.aborted) return;
      if (colors) await deps.save(item.id, colors);
    } catch (error) {
      if (stopsBackfill(error)) session.stopped = true;
    }
  }
}
