import { browser } from 'wxt/browser';
import { compressImageBlob, MAX_SOURCE_BYTES, mediaPathFor } from './image';
import type { StratoApi } from './types';
import { validateHttpUrl } from './util';

export const CONTEXT_MENU_SAVE_IMAGE = 'strato-save-image';
const ALL_URLS = { origins: ['<all_urls>'] };

/**
 * Context-menu "Save image to Strato". Must be called synchronously from the
 * menu click so the permission prompt keeps its user gesture.
 */
export async function saveImageFromContextMenu(
  api: StratoApi,
  info: { srcUrl?: string; pageUrl?: string },
  tab?: { title?: string },
): Promise<{ title: string }> {
  const srcUrl = validateHttpUrl(info.srcUrl);
  if (!srcUrl) throw new Error('Only http:// and https:// images can be saved.');

  // First await in the handler: request() resolves immediately when already granted.
  const granted = await browser.permissions.request(ALL_URLS);
  if (!granted) {
    throw new Error('Strato needs access to the image\'s website to download it. Allow it when asked and try again.');
  }

  const response = await fetch(srcUrl, { credentials: 'omit' });
  if (!response.ok) throw new Error(`Could not download the image (HTTP ${response.status}).`);
  const declared = Number(response.headers.get('content-length') ?? 0);
  if (declared > MAX_SOURCE_BYTES) throw new Error('Image is too large to save.');
  const raw = await response.blob();
  if (raw.size > MAX_SOURCE_BYTES) throw new Error('Image is too large to save.');
  if (raw.type && !raw.type.startsWith('image/')) throw new Error('That link is not an image.');

  const compressed = await compressImageBlob(raw);
  const userId = await api.getUserId();
  const path = mediaPathFor(userId, srcUrl, compressed.extension);
  await api.uploadMedia(path, compressed.blob, compressed.contentType);

  const title = tab?.title ? `Image from ${tab.title}` : path.split('/').pop()!;
  await api.createItem({
    type: 'image',
    title: title.slice(0, 500),
    url: validateHttpUrl(info.pageUrl) ?? srcUrl,
    media_path: path,
    tags: [],
    source: 'extension',
  });
  return { title };
}
