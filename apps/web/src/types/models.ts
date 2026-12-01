export type ItemType = 'link' | 'image' | 'note';

export interface Collection {
  id: string;
  user_id: string;
  parent_id: string | null;
  name: string;
  icon: string | null;
  color: string | null;
  created_at: string;
  updated_at: string;
}

export interface Item {
  id: string;
  user_id: string;
  collection_id: string | null;
  type: ItemType;
  url: string | null;
  title: string;
  description: string | null;
  cover_image_url: string | null;
  tags: string[];
  is_favorite: boolean;
  deleted_at: string | null;
  created_at: string;
  updated_at: string;
}

export type QuickFilter = 'all' | 'favorites' | 'unsorted';
export type ViewMode = 'grid' | 'list';
export type ThemeMode = 'light' | 'dark';

export interface CollectionNode extends Collection {
  children: CollectionNode[];
  directCount: number;
  totalCount: number;
  depth: number;
}

export interface TagStat {
  tag: string;
  count: number;
}

export interface AppUser {
  id: string;
  email: string;
  mode: 'supabase' | 'local';
}

export interface ScrapedMetadata {
  url: string;
  title: string;
  description: string;
  cover_image_url: string | null;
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
  cover_image_url: string | null;
  tags: string[];
  is_favorite: boolean;
}

export interface UpdateItemInput {
  collection_id?: string | null;
  url?: string | null;
  title?: string;
  description?: string | null;
  cover_image_url?: string | null;
  tags?: string[];
  is_favorite?: boolean;
}
