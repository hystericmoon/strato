/** "Already saved" lookup helpers. */
import { normalizeUrl, type Item } from '@strato/shared';

export type SavedItem = Pick<Item, 'id' | 'source' | 'created_at'>;

export function lookupUrls(url: string): string[] {
  return [...new Set([url, normalizeUrl(url)])];
}

const FROM: Record<string, string> = { android: ' from your phone', web: ' from the web app', extension: ' from this extension' };

export function savedSentence({ source, created_at }: Pick<SavedItem, 'source' | 'created_at'>, now = new Date(), locale?: string): string {
  const when = new Date(created_at);
  const from = (source && FROM[source]) || '';
  if (Number.isNaN(when.getTime())) return `You saved this page${from}.`;
  const date = when.toLocaleDateString(locale, {
    day: 'numeric',
    month: 'long',
    ...(when.getFullYear() === now.getFullYear() ? {} : { year: 'numeric' }),
  });
  return `You saved this page${from} on ${date}.`;
}
