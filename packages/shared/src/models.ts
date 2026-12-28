import type { ColorFamily } from './colors.ts';
import type { Database } from './database.types.ts';

type Tables = Database['public']['Tables'];

export type Collection = Tables['collections']['Row'];
export type CollectionInsert = Tables['collections']['Insert'];
export type CollectionUpdate = Tables['collections']['Update'];

export type Item = Tables['items']['Row'];
export type ItemInsert = Tables['items']['Insert'];
export type ItemUpdate = Tables['items']['Update'];

export type Project = Tables['projects']['Row'];
export type ProjectUpdate = Pick<Tables['projects']['Update'], 'name' | 'question'>;

/** Puts one reference on one project's board. The verdict belongs here, not to the item. */
export type ProjectItem = Tables['project_items']['Row'];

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

/**
 * Edge function `scrape`: POST {SUPABASE_URL}/functions/v1/scrape
 * Headers: Authorization: Bearer <user access token>, apikey: <anon key>
 * Body: { url: string }  →  200 ScrapeResult | 4xx/5xx { error: string }
 */
export const SCRAPE_FUNCTION = 'scrape';
export interface ScrapeRequest { url: string }
export interface ScrapeResult {
  url: string;              // final URL after redirects
  title: string;
  description: string;
  image_url: string | null; // og:image / twitter:image, absolute https URL
  /** Colour families of that image. Empty: analysed, nothing usable
   * (also for unsupported formats). Null or missing: no image, or a failure worth retrying. */
  colors?: ColorFamily[] | null;
}

/** Max length of `items.note`, the user's answer to "Why are you saving this?". */
export const ITEM_NOTE_MAX_LENGTH = 2000;

/**
 * Wording shared by every save sheet, so all apps ask the same things in the same order:
 * title, note, collection, tags, Save. Android mirrors these in strings.xml.
 */
export const SAVE_COPY = {
  heading: 'Save reference',
  title: 'Title',
  note: 'Why are you saving this?',
  collection: 'Collection',
  /** Label of the null collection_id. */
  inbox: 'Inbox',
  tags: 'Tags',
  tagsHint: 'Separate with commas',
  save: 'Save',
  saving: 'Saving…',
  saved: 'Saved to Strato',
} as const;
