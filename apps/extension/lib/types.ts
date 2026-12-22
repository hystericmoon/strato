import type { Collection, CollectionInsert, CollectionUpdate, Item, ItemInsert, ItemUpdate } from '@strato/shared';
import type { Browser } from 'wxt/browser';

export type BookmarkNode = Browser.bookmarks.BookmarkTreeNode;

/** The subset of `browser.bookmarks` the engine uses (injectable for tests). */
export interface BookmarksApi {
  get(id: string): Promise<BookmarkNode[]>;
  getChildren(id: string): Promise<BookmarkNode[]>;
  getSubTree(id: string): Promise<BookmarkNode[]>;
  create(details: { parentId?: string; title?: string; url?: string; index?: number }): Promise<BookmarkNode>;
  update(id: string, changes: { title?: string; url?: string }): Promise<BookmarkNode>;
  move(id: string, destination: { parentId?: string; index?: number }): Promise<BookmarkNode>;
  remove(id: string): Promise<void>;
  removeTree(id: string): Promise<void>;
}

/** Remote data access used by sync. Implemented over supabase-js; faked in tests. */
export interface StratoApi {
  isSignedIn(): Promise<boolean>;
  getUserId(): Promise<string>;
  fetchCollectionsSince(cursor: number, limit: number): Promise<Collection[]>;
  fetchLinkItemsSince(cursor: number, limit: number): Promise<Item[]>;
  createItem(input: ItemInsert): Promise<Item>;
  updateItem(id: string, patch: ItemUpdate): Promise<void>;
  softDeleteItem(id: string): Promise<void>;
  createCollection(input: CollectionInsert): Promise<Collection>;
  updateCollection(id: string, patch: CollectionUpdate): Promise<void>;
  softDeleteCollection(id: string): Promise<void>;
  /** Newest non-deleted item whose url is one of these. */
  findItemByUrls(urls: string[]): Promise<Item | null>;
  uploadMedia(path: string, blob: Blob, contentType: string): Promise<void>;
}

export interface SessionSummary {
  userId: string;
  email: string;
  expiresAt: number | null;
}
