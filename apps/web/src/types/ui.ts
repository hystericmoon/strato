import type { ColorFamily, ItemType, ItemUpdate } from '@strato/shared';

export type ViewMode = 'grid' | 'list';
export type ThemeMode = 'light' | 'dark';

export interface AppUser {
  id: string;
  email: string;
}

export interface CreateCollectionInput {
  name: string;
  parent_id: string | null;
  icon: string;
  color: string;
}

export interface CreateItemInput {
  type: ItemType;
  collection_id: string | null;
  url: string | null;
  title: string;
  description: string | null;
  /** Why the user saved it, in their own words. */
  note: string | null;
  /** External og:image of a link. Never a storage URL. */
  image_url: string | null;
  /** Object path in the private media bucket (image items). */
  media_path: string | null;
  tags: string[];
  is_favorite: boolean;
  /** Null or missing: not analysed yet. */
  colors?: ColorFamily[] | null;
}

export type UpdateItemInput = Pick<
  ItemUpdate,
  'collection_id' | 'url' | 'title' | 'description' | 'note' | 'image_url' | 'tags' | 'is_favorite' | 'patterns' | 'platform'
>;

export interface CreateProjectInput {
  name: string;
  question: string | null;
}
