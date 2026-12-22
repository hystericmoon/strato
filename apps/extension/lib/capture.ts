/** Area capture, run by the service worker: overlay, screenshot, crop, reopen the save sheet. */
import { browser } from 'wxt/browser';
import { cropRegion, parseSelection, type Selection } from './area';
import { selectAreaOverlay } from './area-overlay';
import type { Draft, DraftStore } from './draft';
import { compressImageBlob } from './image';
import { errorMessage } from './util';

export const AREA_UNSUPPORTED = 'This page doesn\u2019t allow area selection. Save the page instead.';
export const SELECTION_TIMEOUT_MS = 3 * 60 * 1000;
const KEEPALIVE_MS = 20_000;

export async function blobToDataUrl(blob: Blob): Promise<string> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return `data:${blob.type};base64,${btoa(binary)}`;
}

/** Cuts the selection out of a viewport screenshot; longest side capped at 1600px. */
export async function cropScreenshot(screenshot: string, selection: Selection): Promise<string> {
  const bitmap = await createImageBitmap(await (await fetch(screenshot)).blob());
  try {
    const { x, y, width, height } = cropRegion(selection, bitmap.width, bitmap.height);
    const canvas = new OffscreenCanvas(width, height);
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas is not available in this browser.');
    ctx.drawImage(bitmap, x, y, width, height, 0, 0, width, height);
    const { blob } = await compressImageBlob(await canvas.convertToBlob({ type: 'image/png' }));
    return await blobToDataUrl(blob);
  } finally {
    bitmap.close();
  }
}

export function createAreaCapture(opts: { drafts: DraftStore; notify: (title: string, message: string) => void }) {
  const { drafts, notify } = opts;
  let running: number | null = null;

  /** The tab, only while it is still the one on screen and still on the draft's page. */
  async function activeDraftTab(draft: Draft) {
    const tab = await browser.tabs.get(draft.tabId);
    return tab.active && tab.url === draft.url ? tab : null;
  }

  async function reopen(windowId: number) {
    try {
      await browser.action.openPopup({ windowId });
    } catch {
      await browser.windows.create({ url: browser.runtime.getURL('/popup.html?draft=1' as never), type: 'popup', width: 400, height: 640 });
    }
  }

  /** The draft this selection belongs to, unless it was saved or cleared in the meantime. */
  async function pending(tabId: number) {
    const draft = await drafts.get();
    return draft && draft.tabId === tabId && draft.status === 'selecting' ? draft : null;
  }

  async function run(tabId: number) {
    // Any extension API call resets the service worker's idle timer while the user is selecting.
    const keepAlive = setInterval(() => void browser.runtime.getPlatformInfo(), KEEPALIVE_MS);
    const stop = setTimeout(() => clearInterval(keepAlive), SELECTION_TIMEOUT_MS);
    try {
      const [injection] = await browser.scripting.executeScript({
        target: { tabId },
        func: selectAreaOverlay,
        args: [SELECTION_TIMEOUT_MS],
      });
      const value: unknown = injection?.result;
      // 'busy': an overlay from an earlier start owns the draft. undefined: the page went away.
      if (value === 'busy' || value === undefined) return;
      const draft = await pending(tabId);
      if (!draft) return;
      if (value === null) {
        await drafts.set({ ...draft, status: 'cancelled' });
        const tab = await activeDraftTab(draft);
        if (tab) await reopen(tab.windowId);
        return;
      }
      const selection = parseSelection(value);
      if (!selection) throw new Error('That selection could not be captured.');
      const changed = 'The tab changed before the area could be captured. Try again on the page.';
      const tab = await activeDraftTab(draft);
      if (!tab) throw new Error(changed);
      const screenshot = await browser.tabs.captureVisibleTab(tab.windowId, { format: 'png' });
      if (!(await activeDraftTab(draft))) throw new Error(changed);
      const image = await cropScreenshot(screenshot, selection);
      const latest = await pending(tabId);
      if (!latest) return;
      await drafts.set({ ...latest, status: 'ready', mode: 'area', image, savedAt: Date.now() });
      await reopen(tab.windowId);
    } catch (err) {
      const message = errorMessage(err);
      const draft = await pending(tabId);
      if (draft) await drafts.set({ ...draft, status: 'cancelled', error: message });
      notify('Could not capture the area', message);
      const tab = draft && (await activeDraftTab(draft).catch(() => null));
      if (tab) await reopen(tab.windowId);
    } finally {
      clearInterval(keepAlive);
      clearTimeout(stop);
      running = null;
    }
  }

  /** Answers as soon as the page is known to be scriptable; the selection carries on after the popup closes. */
  async function start(tabId: unknown): Promise<{ ok: boolean; error?: string }> {
    if (typeof tabId !== 'number' || !Number.isInteger(tabId)) return { ok: false, error: AREA_UNSUPPORTED };
    // A second start for the same tab keeps the overlay that is already up.
    if (running === tabId) return { ok: true };
    try {
      const [probe] = await browser.scripting.executeScript({ target: { tabId }, func: () => document.contentType });
      if (probe?.result === 'application/pdf') return { ok: false, error: AREA_UNSUPPORTED };
      const tab = await browser.tabs.get(tabId);
      // Matters for the fallback window, which would otherwise sit on top of the page.
      await browser.windows.update(tab.windowId, { focused: true });
    } catch {
      return { ok: false, error: AREA_UNSUPPORTED };
    }
    running = tabId;
    void run(tabId);
    return { ok: true };
  }

  return { start };
}
