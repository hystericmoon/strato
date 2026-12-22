import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  MEDIA_BUCKET,
  SIGNED_URL_TTL_SECONDS,
  buildMediaPath,
  isSafeDisplayUrl,
  type Collection,
  type ColorFamily,
  type Item,
  SAVE_COPY,
} from '@strato/shared';
import type { CompressedImageResult } from '@strato/shared';
import type { StratoClient } from '../lib/supabase';
import { SignedUrlCache } from '../lib/mediaUrls';
import { useColorBackfill } from './useColorBackfill';
import type {
  AppUser,
  CreateCollectionInput,
  CreateItemInput,
  UpdateItemInput,
} from '../types/ui';

interface UseWorkspaceDataOptions {
  supabase: StratoClient | null;
  user: AppUser | null;
  onItemSynced: (item: Item) => void;
  onNotify: (message: string) => void;
}

function normalizeItem(row: Item): Item {
  return { ...row, tags: Array.isArray(row.tags) ? row.tags : [] };
}

export interface CollectionRestorePoint {
  collectionId: string;
  releasedItemIds: string[];
  releasedChildIds: string[];
}

export function useWorkspaceData({
  supabase,
  user,
  onItemSynced,
  onNotify,
}: UseWorkspaceDataOptions) {
  const [collections, setCollections] = useState<Collection[]>([]);
  const [items, setItems] = useState<Item[]>([]);
  const [loading, setLoading] = useState(true);
  /** Whose data is in state. `loading` alone is false for one render between sign-in and the fetch. */
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Deduplicate realtime INSERT echoes created by this tab so only external saves trigger the sync snackbar.
  const localCreatedIdsRef = useRef<Set<string>>(new Set());
  const hasSubscribedRef = useRef(false);
  const onItemSyncedRef = useRef(onItemSynced);
  onItemSyncedRef.current = onItemSynced;

  // Signed URLs for private media, batched per load, cached in memory and refreshed before expiry.
  const [signedUrls, setSignedUrls] = useState<Record<string, string>>({});
  const urlCache = useMemo(
    () =>
      new SignedUrlCache(async (paths) => {
        const out = new Map<string, string>();
        if (!supabase) return out;
        const { data, error: signError } = await supabase.storage
          .from(MEDIA_BUCKET)
          .createSignedUrls(paths, SIGNED_URL_TTL_SECONDS);
        if (signError) throw signError;
        for (const row of data ?? []) {
          if (row.path && row.signedUrl) out.set(row.path, row.signedUrl);
        }
        return out;
      }, SIGNED_URL_TTL_SECONDS),
    [supabase]
  );

  const loadData = useCallback(async (options: { silent?: boolean } = {}) => {
    if (!user || !supabase) {
      setCollections([]);
      setItems([]);
      setLoadedUserId(null);
      setLoading(false);
      return;
    }

    if (!options.silent) setLoading(true);
    setError(null);

    try {
      const [colRes, itemRes] = await Promise.all([
        supabase
          .from('collections')
          .select('*')
          .eq('user_id', user.id)
          .is('deleted_at', null)
          .order('name', { ascending: true }),
        supabase
          .from('items')
          .select('*')
          .eq('user_id', user.id)
          .is('deleted_at', null)
          .order('created_at', { ascending: false }),
      ]);

      if (colRes.error) throw colRes.error;
      if (itemRes.error) throw itemRes.error;

      setCollections(colRes.data ?? []);
      setItems((itemRes.data ?? []).map(normalizeItem));
      setLoadedUserId(user.id);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load workspace data.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  const loadDataRef = useRef(loadData);
  loadDataRef.current = loadData;

  useEffect(() => {
    void loadData();
  }, [loadData]);

  // Sign media paths whenever the set of image items changes; re-run shortly before the earliest expiry.
  useEffect(() => {
    urlCache.clear();
    setSignedUrls({});
  }, [urlCache]);

  useEffect(() => {
    let cancelled = false;
    let timer: number | undefined;
    const paths = items.map((i) => i.media_path).filter((p): p is string => Boolean(p));

    const run = async () => {
      try {
        if (await urlCache.ensure(paths)) {
          if (cancelled) return;
          setSignedUrls(
            Object.fromEntries(paths.flatMap((p) => {
              const url = urlCache.get(p);
              return url ? [[p, url]] : [];
            }))
          );
        }
      } catch {
        // Images fall back to placeholders; the next items change retries.
      }
      const next = urlCache.nextRefreshAt();
      if (!cancelled && next !== null) {
        timer = window.setTimeout(() => void run(), Math.max(30_000, next - Date.now()));
      }
    };
    void run();
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [items, urlCache]);

  const getImageSrc = useCallback(
    (item: Item): string | null => {
      if (item.media_path) return signedUrls[item.media_path] ?? null;
      return isSafeDisplayUrl(item.image_url) ? item.image_url : null;
    },
    [signedUrls]
  );

  const signMedia = useCallback(
    async (path: string) => {
      await urlCache.ensure([path]);
      return urlCache.get(path);
    },
    [urlCache]
  );
  // Updates in place: the grid keeps its order and nothing takes focus.
  const applyColors = useCallback((itemId: string, colors: ColorFamily[]) => {
    setItems((prev) =>
      prev.map((i) => (i.id === itemId && i.colors === null ? { ...i, colors } : i))
    );
  }, []);
  useColorBackfill({
    supabase,
    userId: user && loadedUserId === user.id ? user.id : null,
    items,
    signMedia,
    onSaved: applyColors,
  });

  useEffect(() => {
    if (!user || !supabase) return;

    const channel = supabase
      .channel(`strato-realtime-${user.id}`)
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'items',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const normalized = normalizeItem(payload.new as Item);
            if (normalized.deleted_at) return;

            setItems((prev) => {
              if (prev.some((i) => i.id === normalized.id)) {
                return prev.map((i) => (i.id === normalized.id ? normalized : i));
              }
              return [normalized, ...prev];
            });

            if (!localCreatedIdsRef.current.has(normalized.id)) {
              onItemSyncedRef.current(normalized);
            }
          } else if (payload.eventType === 'UPDATE') {
            const normalized = normalizeItem(payload.new as Item);
            if (normalized.deleted_at) {
              setItems((prev) => prev.filter((i) => i.id !== normalized.id));
            } else {
              setItems((prev) => {
                const exists = prev.some((i) => i.id === normalized.id);
                if (!exists) return [normalized, ...prev];
                return prev.map((i) => (i.id === normalized.id ? normalized : i));
              });
            }
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setItems((prev) => prev.filter((i) => i.id !== oldRow.id));
            }
          }
        }
      )
      .on(
        'postgres_changes',
        {
          event: '*',
          schema: 'public',
          table: 'collections',
          filter: `user_id=eq.${user.id}`,
        },
        (payload) => {
          if (payload.eventType === 'INSERT') {
            const incoming = payload.new as Collection;
            if (incoming.deleted_at) return;
            setCollections((prev) => {
              if (prev.some((c) => c.id === incoming.id)) return prev;
              return [...prev, incoming];
            });
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Collection;
            if (updated.deleted_at) {
              setCollections((prev) => prev.filter((c) => c.id !== updated.id));
            } else {
              setCollections((prev) =>
                prev.some((c) => c.id === updated.id)
                  ? prev.map((c) => (c.id === updated.id ? updated : c))
                  : [...prev, updated]
              );
            }
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setCollections((prev) => prev.filter((c) => c.id !== oldRow.id));
            }
          }
        }
      )
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Events may have been missed while the socket was down: refetch on every re-subscribe.
          if (hasSubscribedRef.current) void loadDataRef.current({ silent: true });
          hasSubscribedRef.current = true;
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, user]);

  const createCollection = useCallback(
    async (input: CreateCollectionInput): Promise<Collection> => {
      if (!user || !supabase) throw new Error('Sign in to create a collection.');

      const { data, error: insertError } = await supabase
        .from('collections')
        .insert({
          parent_id: input.parent_id,
          name: input.name.trim(),
          icon: input.icon,
          color: input.color,
        })
        .select('*')
        .single();

      if (insertError) throw insertError;
      const created = data;
      setCollections((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created]
      );
      onNotify(`Collection "${created.name}" created`);
      return created;
    },
    [supabase, user, onNotify]
  );

  const deleteCollection = useCallback(
    async (collectionId: string): Promise<CollectionRestorePoint | null> => {
      if (!user || !supabase) return null;

      // Remember what the DB trigger releases so Undo can put it back.
      const releasedItemIds = items.filter((i) => i.collection_id === collectionId).map((i) => i.id);
      const releasedChildIds = collections.filter((c) => c.parent_id === collectionId).map((c) => c.id);

      const { error: delError } = await supabase
        .from('collections')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', collectionId);

      if (delError) throw delError;
      setCollections((prev) =>
        prev
          .filter((c) => c.id !== collectionId)
          .map((c) => (c.parent_id === collectionId ? { ...c, parent_id: null } : c))
      );
      setItems((prev) =>
        prev.map((i) =>
          i.collection_id === collectionId ? { ...i, collection_id: null } : i
        )
      );
      return { collectionId, releasedItemIds, releasedChildIds };
    },
    [supabase, user, items, collections]
  );

  const restoreCollection = useCallback(
    async ({ collectionId, releasedItemIds, releasedChildIds }: CollectionRestorePoint) => {
      if (!supabase) return;
      const { error: restoreError } = await supabase
        .from('collections')
        .update({ deleted_at: null })
        .eq('id', collectionId);
      if (restoreError) throw restoreError;

      if (releasedChildIds.length > 0) {
        const { error: e } = await supabase
          .from('collections')
          .update({ parent_id: collectionId })
          .in('id', releasedChildIds)
          .is('deleted_at', null);
        if (e) throw e;
      }
      if (releasedItemIds.length > 0) {
        const { error: e } = await supabase
          .from('items')
          .update({ collection_id: collectionId })
          .in('id', releasedItemIds)
          .is('deleted_at', null);
        if (e) throw e;
      }
      await loadData({ silent: true });
    },
    [supabase, loadData]
  );

  /** Uploads to the private bucket and returns the object path to store as `media_path`. */
  const uploadMediaImage = useCallback(
    async (compressed: CompressedImageResult): Promise<string> => {
      if (!user || !supabase) throw new Error('Sign in to upload media.');

      const storagePath = buildMediaPath(user.id, compressed.fileName);
      const { error: uploadError } = await supabase.storage
        .from(MEDIA_BUCKET)
        .upload(storagePath, compressed.blob, {
          contentType: compressed.mimeType,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;
      return storagePath;
    },
    [supabase, user]
  );

  const createItem = useCallback(
    async (input: CreateItemInput): Promise<Item> => {
      if (!user || !supabase) throw new Error('Sign in to save references.');

      const { data, error: insertError } = await supabase
        .from('items')
        .insert({
          collection_id: input.collection_id,
          type: input.type,
          url: input.url,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          note: input.note?.trim() || null,
          image_url: input.image_url,
          media_path: input.media_path,
          tags: input.tags,
          colors: input.colors ?? null,
          is_favorite: input.is_favorite,
          source: 'web',
        })
        .select('*')
        .single();

      if (insertError) {
        // Don't leave an orphaned upload behind when the row never got created.
        if (input.media_path) {
          await supabase.storage.from(MEDIA_BUCKET).remove([input.media_path]).catch(() => {});
        }
        throw insertError;
      }
      const created = normalizeItem(data);
      localCreatedIdsRef.current.add(created.id);
      setItems((prev) =>
        prev.some((i) => i.id === created.id) ? prev : [created, ...prev]
      );
      onNotify(SAVE_COPY.saved);
      return created;
    },
    [supabase, user, onNotify]
  );

  const updateItem = useCallback(
    async (itemId: string, patch: UpdateItemInput): Promise<void> => {
      if (!user || !supabase) return;
      const now = new Date().toISOString();

      setItems((prev) =>
        prev.map((item) =>
          item.id === itemId ? { ...item, ...patch, updated_at: now } : item
        )
      );

      const { error: updateError } = await supabase
        .from('items')
        .update(patch)
        .eq('id', itemId);

      if (updateError) {
        await loadData({ silent: true });
        throw updateError;
      }
    },
    [supabase, user, loadData]
  );

  const toggleFavorite = useCallback(
    async (item: Item) => {
      await updateItem(item.id, { is_favorite: !item.is_favorite });
    },
    [updateItem]
  );

  const softDeleteItem = useCallback(
    async (itemId: string) => {
      if (!user || !supabase) return;
      const now = new Date().toISOString();

      setItems((prev) => prev.filter((item) => item.id !== itemId));

      const { error: delError } = await supabase
        .from('items')
        .update({ deleted_at: now })
        .eq('id', itemId);

      if (delError) {
        await loadData({ silent: true });
        throw delError;
      }
    },
    [supabase, user, loadData]
  );

  const restoreItem = useCallback(
    async (itemId: string) => {
      if (!supabase) return;
      const { data, error: restoreError } = await supabase
        .from('items')
        .update({ deleted_at: null })
        .eq('id', itemId)
        .select('*')
        .single();
      if (restoreError) throw restoreError;
      const restored = normalizeItem(data);
      setItems((prev) =>
        prev.some((i) => i.id === restored.id) ? prev : [restored, ...prev]
      );
    },
    [supabase]
  );

  return {
    collections,
    items,
    loading,
    loadedUserId,
    error,
    reload: loadData,
    createCollection,
    deleteCollection,
    restoreCollection,
    getImageSrc,
    uploadMediaImage,
    createItem,
    updateItem,
    toggleFavorite,
    softDeleteItem,
    restoreItem,
  };
}
