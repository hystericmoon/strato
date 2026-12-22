import { useEffect, useRef } from 'react';
import { SCRAPE_FUNCTION, type ColorFamily, type Item, type ScrapeResult } from '@strato/shared';
import type { StratoClient } from '../lib/supabase';
import {
  colorsFromImage,
  createBackfillSession,
  runBackfill,
  type BackfillSession,
} from '../lib/itemColors';

interface Options {
  supabase: StratoClient | null;
  /** Set once this user's library has loaded. */
  userId: string | null;
  items: Item[];
  signMedia: (path: string) => Promise<string | undefined>;
  onSaved: (itemId: string, colors: ColorFamily[]) => void;
}

function sleep(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', done);
      resolve();
    };
    const timer = setTimeout(done, ms);
    signal.addEventListener('abort', done);
  });
}

function whenReady(signal: AbortSignal): Promise<void> {
  const ready = () => document.visibilityState === 'visible' && navigator.onLine;
  if (ready() || signal.aborted) return Promise.resolve();
  return new Promise((resolve) => {
    const check = () => {
      if (!ready() && !signal.aborted) return;
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('online', check);
      signal.removeEventListener('abort', check);
      resolve();
    };
    document.addEventListener('visibilitychange', check);
    window.addEventListener('online', check);
    signal.addEventListener('abort', check);
  });
}

/** Analyses older references in the background. Silent: a failure just leaves `colors` null. */
export function useColorBackfill(options: Options) {
  const { supabase, userId } = options;
  const latest = useRef(options);
  latest.current = options;
  const session = useRef<{ userId: string; state: BackfillSession } | null>(null);

  useEffect(() => {
    if (!supabase || !userId) {
      return;
    }
    if (session.current?.userId !== userId) {
      session.current = { userId, state: createBackfillSession() };
    }
    const controller = new AbortController();

    void runBackfill(
      {
        items: () => latest.current.items,
        whenReady,
        sleep,
        now: Date.now,
        analyseStored: async (path) => {
          const url = await latest.current.signMedia(path);
          return url ? colorsFromImage(url) : null;
        },
        scrape: async (url) => {
          const { data, error } = await supabase.functions.invoke<ScrapeResult>(SCRAPE_FUNCTION, {
            body: { url },
          });
          if (error || !data) {
            const response = (error as { context?: unknown } | null)?.context;
            throw { status: response instanceof Response ? response.status : undefined };
          }
          return data;
        },
        save: async (itemId, colors) => {
          const { data, error, status } = await supabase
            .from('items')
            .update({ colors })
            .eq('id', itemId)
            .is('colors', null)
            .select('id');
          if (error) throw { status };
          if (data?.length && !controller.signal.aborted) latest.current.onSaved(itemId, colors);
        },
      },
      session.current.state,
      controller.signal
    );

    return () => controller.abort();
  }, [supabase, userId]);
}
