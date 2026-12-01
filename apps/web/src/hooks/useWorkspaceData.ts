import { useCallback, useEffect, useRef, useState } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import type {
  AppUser,
  Collection,
  CreateCollectionInput,
  CreateItemInput,
  Item,
  UpdateItemInput,
} from '../types/models';
import { buildMediaStoragePath } from '../utils/url';
import type { CompressedImageResult } from '../utils/imageCompress';

interface UseWorkspaceDataOptions {
  supabase: SupabaseClient | null;
  user: AppUser | null;
  onItemSynced: (item: Item) => void;
  onNotify: (message: string) => void;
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
  const [error, setError] = useState<string | null>(null);

  // Deduplicate realtime INSERT echoes created by this tab so only external saves trigger the sync snackbar.
  const localCreatedIdsRef = useRef<Set<string>>(new Set());
  const onItemSyncedRef = useRef(onItemSynced);
  onItemSyncedRef.current = onItemSynced;

  const loadData = useCallback(async () => {
    if (!user || !supabase) {
      setCollections([]);
      setItems([]);
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    try {
      const [colRes, itemRes] = await Promise.all([
        supabase
          .from('collections')
          .select('*')
          .eq('user_id', user.id)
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

      setCollections((colRes.data as Collection[]) ?? []);
      setItems(
        ((itemRes.data as Item[]) ?? []).map((row) => ({
          ...row,
          tags: Array.isArray(row.tags) ? row.tags : [],
        }))
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Unable to load workspace data.';
      setError(msg);
    } finally {
      setLoading(false);
    }
  }, [supabase, user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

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
            const incoming = payload.new as Item;
            const normalized: Item = {
              ...incoming,
              tags: Array.isArray(incoming.tags) ? incoming.tags : [],
            };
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
            const updated = payload.new as Item;
            const normalized: Item = {
              ...updated,
              tags: Array.isArray(updated.tags) ? updated.tags : [],
            };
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
            setCollections((prev) => {
              if (prev.some((c) => c.id === incoming.id)) return prev;
              return [...prev, incoming];
            });
          } else if (payload.eventType === 'UPDATE') {
            const updated = payload.new as Collection;
            setCollections((prev) =>
              prev.map((c) => (c.id === updated.id ? updated : c))
            );
          } else if (payload.eventType === 'DELETE') {
            const oldRow = payload.old as { id?: string };
            if (oldRow?.id) {
              setCollections((prev) => prev.filter((c) => c.id !== oldRow.id));
            }
          }
        }
      )
      .subscribe();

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
          user_id: user.id,
          parent_id: input.parent_id,
          name: input.name.trim(),
          icon: input.icon,
          color: input.color,
        })
        .select('*')
        .single();

      if (insertError) throw insertError;
      const created = data as Collection;
      setCollections((prev) =>
        prev.some((c) => c.id === created.id) ? prev : [...prev, created]
      );
      onNotify(`Collection "${created.name}" created`);
      return created;
    },
    [supabase, user, onNotify]
  );

  const deleteCollection = useCallback(
    async (collectionId: string) => {
      if (!user || !supabase) return;

      const { error: delError } = await supabase
        .from('collections')
        .delete()
        .eq('id', collectionId)
        .eq('user_id', user.id);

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
      onNotify('Collection deleted');
    },
    [supabase, user, onNotify]
  );

  const uploadMediaImage = useCallback(
    async (compressed: CompressedImageResult): Promise<string> => {
      if (!user || !supabase) throw new Error('Sign in to upload media.');

      const storagePath = buildMediaStoragePath(user.id, compressed.fileName);
      const { error: uploadError } = await supabase.storage
        .from('media')
        .upload(storagePath, compressed.blob, {
          contentType: compressed.mimeType,
          cacheControl: '3600',
          upsert: false,
        });

      if (uploadError) throw uploadError;

      const { data: publicData } = supabase.storage
        .from('media')
        .getPublicUrl(storagePath);

      return publicData.publicUrl;
    },
    [supabase, user]
  );

  const createItem = useCallback(
    async (input: CreateItemInput): Promise<Item> => {
      if (!user || !supabase) throw new Error('Sign in to save items.');

      const { data, error: insertError } = await supabase
        .from('items')
        .insert({
          user_id: user.id,
          collection_id: input.collection_id,
          type: input.type,
          url: input.url,
          title: input.title.trim(),
          description: input.description?.trim() || null,
          cover_image_url: input.cover_image_url,
          tags: input.tags,
          is_favorite: input.is_favorite,
        })
        .select('*')
        .single();

      if (insertError) throw insertError;
      const created: Item = {
        ...(data as Item),
        tags: Array.isArray((data as Item).tags) ? (data as Item).tags : [],
      };
      localCreatedIdsRef.current.add(created.id);
      setItems((prev) =>
        prev.some((i) => i.id === created.id) ? prev : [created, ...prev]
      );
      onNotify('Saved to board');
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
        .update({ ...patch, updated_at: now })
        .eq('id', itemId)
        .eq('user_id', user.id);

      if (updateError) {
        await loadData();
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
        .update({ deleted_at: now, updated_at: now })
        .eq('id', itemId)
        .eq('user_id', user.id);

      if (delError) {
        await loadData();
        throw delError;
      }
      onNotify('Item moved to trash');
    },
    [supabase, user, loadData, onNotify]
  );

  return {
    collections,
    items,
    loading,
    error,
    reload: loadData,
    createCollection,
    deleteCollection,
    uploadMediaImage,
    createItem,
    updateItem,
    toggleFavorite,
    softDeleteItem,
  };
}
