import { ITEM_NOTE_MAX_LENGTH } from '@strato/shared';
import { draftMatches, type DraftStore } from './draft';
import { mediaPathFor } from './image';
import { serialize } from './mutex';
import { addRecentCollection } from './popup-state';
import type { SyncContext } from './sync-engine';
import { parseTagsInput, validateHttpUrl } from './util';

export interface SaveAreaPayload {
  url?: string;
  title?: string;
  note?: string;
  collection_id?: string | null;
  tags?: string | string[];
}

let saving = false;

/** Uploads the draft's crop as an image item. Images are never mirrored as Chrome bookmarks. */
export async function saveArea(ctx: SyncContext, drafts: DraftStore, payload: SaveAreaPayload) {
  if (saving) throw new Error('This area is already being saved.');
  saving = true;
  try {
    const draft = await drafts.get();
    const url = validateHttpUrl(payload.url);
    if (!url || !draftMatches(draft, payload.url, ctx.now?.().getTime()) || !draft.image) {
      throw new Error('The selected area is no longer available. Select it again.');
    }
    const userId = await ctx.api.getUserId();
    let uploaded = draft.uploaded?.userId === userId ? draft.uploaded : undefined;
    if (!uploaded) {
      const blob = await (await fetch(draft.image)).blob();
      const extension = blob.type === 'image/png' ? 'png' : blob.type === 'image/jpeg' ? 'jpg' : 'webp';
      uploaded = { path: mediaPathFor(userId, url, extension), userId };
      await ctx.api.uploadMedia(uploaded.path, blob, blob.type);
      await drafts.set({ ...draft, uploaded });
    }
    const collectionId = payload.collection_id || null;
    const item = await ctx.api.createItem({
      type: 'image',
      title: (String(payload.title ?? '').trim() || url).slice(0, 500),
      url,
      media_path: uploaded.path,
      note: String(payload.note ?? '').trim().slice(0, ITEM_NOTE_MAX_LENGTH) || null,
      collection_id: collectionId,
      tags: parseTagsInput(payload.tags),
      source: 'extension',
    });
    await drafts.clear();
    await serialize(async () => {
      const state = await ctx.storage.getSyncState();
      await ctx.storage.setSyncState({
        last_error: null,
        last_collection_id: collectionId,
        recent_collection_ids: addRecentCollection(state.recent_collection_ids, collectionId),
      });
    });
    return { ok: true as const, item };
  } finally {
    saving = false;
  }
}
