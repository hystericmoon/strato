import type { Database } from './database.types.ts';

type Tables = Database['public']['Tables'];

export type Collection = Tables['collections']['Row'];
export type CollectionInsert = Tables['collections']['Insert'];
export type CollectionUpdate = Tables['collections']['Update'];

export type Item = Tables['items']['Row'];
export type ItemInsert = Tables['items']['Insert'];
export type ItemUpdate = Tables['items']['Update'];

export const ITEM_TYPES = ['link', 'image', 'note'] as const;
export type ItemType = (typeof ITEM_TYPES)[number];

export const ITEM_SOURCES = ['web', 'extension', 'android'] as const;
export type ItemSource = (typeof ITEM_SOURCES)[number];

/** Private storage bucket. Objects live at `{user_id}/{file}`; read them via signed URLs. */
export const MEDIA_BUCKET = 'media';
export const MEDIA_MAX_BYTES = 10 * 1024 * 1024;
export const SIGNED_URL_TTL_SECONDS = 60 * 60;

export function buildMediaPath(userId: string, fileName: string, now = Date.now()): string {
  const safe = fileName.toLowerCase().replace(/[^a-z0-9._-]+/g, '-').replace(/^-+|-+$/g, '') || 'file';
  return `${userId}/${now}-${safe}`;
}

/**
 * Sync contract: every write bumps `rev` from one global sequence.
 * Pull with `rev > cursor`, order by rev, then store max(rev) as the new cursor.
 * Rows with `deleted_at` set are tombstones: remove them locally, keep the cursor moving.
 */
export const SYNC_PAGE_SIZE = 500;
