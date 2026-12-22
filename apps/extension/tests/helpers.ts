import type { Collection, CollectionInsert, CollectionUpdate, Item, ItemInsert, ItemUpdate } from '@strato/shared';
import { fakeBrowser } from 'wxt/testing/fake-browser';
import { createStorage } from '@/lib/storage';
import type { BookmarkNode, BookmarksApi, StratoApi } from '@/lib/types';
import type { SyncContext } from '@/lib/sync-engine';

/** Minimal in-memory chrome.bookmarks (fakeBrowser has no bookmarks implementation). */
export class FakeBookmarks implements BookmarksApi {
  nodes = new Map<string, { id: string; parentId?: string; title: string; url?: string }>();
  private seq = 100;

  constructor() {
    this.nodes.set('0', { id: '0', title: '' });
    this.nodes.set('1', { id: '1', parentId: '0', title: 'Bookmarks bar' });
    this.nodes.set('2', { id: '2', parentId: '0', title: 'Other bookmarks' });
  }

  private view(id: string): BookmarkNode {
    const n = this.nodes.get(id);
    if (!n) throw new Error(`No node ${id}`);
    return { ...n } as BookmarkNode;
  }
  private kids(id: string) {
    return [...this.nodes.values()].filter((n) => n.parentId === id);
  }
  private tree(id: string): BookmarkNode {
    const n = this.view(id);
    if (n.url === undefined) n.children = this.kids(id).map((k) => this.tree(k.id));
    return n;
  }

  async get(id: string) {
    return [this.view(id)];
  }
  async getChildren(id: string) {
    return this.kids(id).map((k) => this.view(k.id));
  }
  async getSubTree(id: string) {
    return [this.tree(id)];
  }
  async create(d: { parentId?: string; title?: string; url?: string }) {
    const id = String(++this.seq);
    this.nodes.set(id, { id, parentId: d.parentId ?? '1', title: d.title ?? '', url: d.url });
    return this.view(id);
  }
  async update(id: string, c: { title?: string; url?: string }) {
    const n = this.nodes.get(id)!;
    if (c.title !== undefined) n.title = c.title;
    if (c.url !== undefined) n.url = c.url;
    return this.view(id);
  }
  async move(id: string, d: { parentId?: string }) {
    this.nodes.get(id)!.parentId = d.parentId;
    return this.view(id);
  }
  async remove(id: string) {
    if (this.kids(id).length) throw new Error('Folder not empty');
    this.nodes.delete(id);
  }
  /** Returns the removed subtree, like chrome's onRemoved `removeInfo.node`. */
  async removeTree(id: string) {
    this.removeTreeSync(id);
  }
  removeTreeSync(id: string): BookmarkNode {
    const tree = this.tree(id);
    const drop = (n: BookmarkNode) => {
      n.children?.forEach(drop);
      this.nodes.delete(n.id);
    };
    drop(tree);
    return tree;
  }
  childrenTitles(id: string) {
    return this.kids(id).map((k) => k.title).sort();
  }
}

export class FakeApi implements StratoApi {
  signedIn = true;
  userId = 'user-1';
  collections: Collection[] = [];
  items: Item[] = [];
  calls: { fn: string; args: unknown[] }[] = [];
  private rev = 0;
  private n = 0;

  bump() {
    return ++this.rev;
  }
  private log(fn: string, ...args: unknown[]) {
    this.calls.push({ fn, args });
  }
  callsTo(fn: string) {
    return this.calls.filter((c) => c.fn === fn);
  }

  addCollection(p: Partial<Collection> & { name: string }): Collection {
    const c: Collection = {
      id: `c${++this.n}`, user_id: this.userId, parent_id: null, icon: null, color: null,
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', deleted_at: null, rev: this.bump(), ...p,
    };
    this.collections.push(c);
    return c;
  }
  addItem(p: Partial<Item> & { url: string }): Item {
    const i: Item = {
      id: `i${++this.n}`, user_id: this.userId, collection_id: null, type: 'link', title: '', description: null,
      image_url: null, media_path: null, note: null, patterns: null, platform: null, colors: null, tags: [], is_favorite: false, source: 'web',
      created_at: '2026-01-01T00:00:00Z', updated_at: '2026-01-01T00:00:00Z', deleted_at: null, rev: this.bump(), ...p,
    };
    this.items.push(i);
    return i;
  }
  touch<T extends { rev: number }>(row: T, patch: Partial<T>) {
    Object.assign(row, patch, { rev: this.bump() });
  }

  async isSignedIn() { return this.signedIn; }
  async getUserId() { return this.userId; }
  async fetchCollectionsSince(cursor: number, limit: number) {
    this.log('fetchCollectionsSince', cursor, limit);
    return this.collections.filter((c) => c.rev > cursor).sort((a, b) => a.rev - b.rev).slice(0, limit);
  }
  async fetchLinkItemsSince(cursor: number, limit: number) {
    this.log('fetchLinkItemsSince', cursor, limit);
    return this.items.filter((i) => i.type === 'link' && i.rev > cursor).sort((a, b) => a.rev - b.rev).slice(0, limit);
  }
  async createItem(input: ItemInsert) {
    this.log('createItem', input);
    return this.addItem({ ...(input as Partial<Item>), url: input.url ?? '', title: input.title ?? '' });
  }
  async updateItem(id: string, patch: ItemUpdate) {
    this.log('updateItem', id, patch);
    this.touch(this.items.find((i) => i.id === id)!, patch as Partial<Item>);
  }
  async softDeleteItem(id: string) {
    this.log('softDeleteItem', id);
    this.touch(this.items.find((i) => i.id === id)!, { deleted_at: 'now' });
  }
  async createCollection(input: CollectionInsert) {
    this.log('createCollection', input);
    return this.addCollection({ ...(input as Partial<Collection>), name: input.name });
  }
  async updateCollection(id: string, patch: CollectionUpdate) {
    this.log('updateCollection', id, patch);
    this.touch(this.collections.find((c) => c.id === id)!, patch as Partial<Collection>);
  }
  async softDeleteCollection(id: string) {
    this.log('softDeleteCollection', id);
    this.touch(this.collections.find((c) => c.id === id)!, { deleted_at: 'now' });
  }
  async findItemByUrls(urls: string[]) {
    this.log('findItemByUrls', urls);
    return (
      this.items
        .filter((i) => !i.deleted_at && i.url !== null && urls.includes(i.url))
        .sort((a, b) => b.created_at.localeCompare(a.created_at))[0] ?? null
    );
  }
  async uploadMedia(path: string, blob: Blob, contentType: string) {
    this.log('uploadMedia', path, blob.size, contentType);
  }
  async fetchItemsPage(afterRev: number, limit: number) {
    this.log('fetchItemsPage', afterRev, limit);
    return this.items.filter((i) => !i.deleted_at && i.rev > afterRev).sort((a, b) => a.rev - b.rev).slice(0, limit);
  }
  async fetchCollectionsPage(afterRev: number, limit: number) {
    this.log('fetchCollectionsPage', afterRev, limit);
    return this.collections.filter((c) => !c.deleted_at && c.rev > afterRev).sort((a, b) => a.rev - b.rev).slice(0, limit);
  }
  async signMediaUrls(paths: string[]) {
    this.log('signMediaUrls', paths);
    return Object.fromEntries(paths.map((p) => [p, `https://signed.test/${p}`]));
  }
}

export function setup(): { ctx: SyncContext; api: FakeApi; bm: FakeBookmarks } {
  fakeBrowser.reset();
  const api = new FakeApi();
  const bm = new FakeBookmarks();
  const storage = createStorage(fakeBrowser.storage.local, `boot-${Math.random()}`);
  return { ctx: { storage, bookmarks: bm, api }, api, bm };
}
