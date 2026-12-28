import { useCallback, useEffect, useRef, useState } from 'react';
import type { Project, ProjectItem, ProjectUpdate, VerdictId } from '@strato/shared';
import type { StratoClient } from '../lib/supabase';
import type { AppUser, CreateProjectInput } from '../types/ui';

interface UseProjectsOptions {
  supabase: StratoClient | null;
  user: AppUser | null;
  onNotify: (message: string) => void;
}

interface Placement {
  verdict: VerdictId;
  position: number;
}

const sameSlot = (a: ProjectItem, b: ProjectItem) =>
  a.project_id === b.project_id && a.item_id === b.item_id;

const putProject = (list: Project[], project: Project) =>
  list.some((p) => p.id === project.id)
    ? list.map((p) => (p.id === project.id ? project : p))
    : [...list, project];

/** One link per project and item, as in the database. Tombstones drop out. */
const putLink = (list: ProjectItem[], link: ProjectItem) => {
  const rest = list.filter((l) => l.id !== link.id && !sameSlot(l, link));
  return link.deleted_at ? rest : [...rest, link];
};

/**
 * Projects and their links, loaded apart from the library so that a failure here
 * (for example tables that are not there yet) never takes the references with it.
 */
export function useProjects({ supabase, user, onNotify }: UseProjectsOptions) {
  const userId = user?.id ?? null;
  const [projects, setProjects] = useState<Project[]>([]);
  const [links, setLinks] = useState<ProjectItem[]>([]);
  const [loadedUserId, setLoadedUserId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const userIdRef = useRef(userId);
  userIdRef.current = userId;
  const loadedRef = useRef<string | null>(null);
  const requestRef = useRef(0);
  // Read by writes that run before the next render.
  const linksRef = useRef<ProjectItem[]>([]);
  const removedRef = useRef(new Map<string, ProjectItem>());
  // Link writes go one at a time, so a move can never overtake the add before it.
  const queueRef = useRef<Promise<unknown>>(Promise.resolve());

  const applyLinks = useCallback((change: (list: ProjectItem[]) => ProjectItem[]) => {
    linksRef.current = change(linksRef.current);
    setLinks(linksRef.current);
  }, []);

  const loadData = useCallback(
    async (options: { silent?: boolean } = {}) => {
      if (!userId || !supabase) return;
      const request = ++requestRef.current;
      if (!options.silent) setError(null);

      const stale = () => userIdRef.current !== userId || requestRef.current !== request;
      try {
        const [projectRes, linkRes] = await Promise.all([
          supabase.from('projects').select('*').eq('user_id', userId).is('deleted_at', null),
          supabase.from('project_items').select('*').eq('user_id', userId).is('deleted_at', null),
        ]);
        if (projectRes.error) throw projectRes.error;
        if (linkRes.error) throw linkRes.error;
        if (stale()) return;
        setProjects(projectRes.data ?? []);
        applyLinks(() => linkRes.data ?? []);
        loadedRef.current = userId;
        setLoadedUserId(userId);
        setError(null);
      } catch (err) {
        // A failed background refresh keeps what is already on screen.
        if (stale() || loadedRef.current === userId) return;
        setError((err as { message?: string }).message || 'Unable to load projects.');
      }
    },
    [supabase, userId, applyLinks]
  );

  const loadDataRef = useRef(loadData);
  loadDataRef.current = loadData;

  // Start from nothing whenever the account changes.
  useEffect(() => {
    setProjects([]);
    applyLinks(() => []);
    removedRef.current.clear();
    loadedRef.current = null;
    setLoadedUserId(null);
    setError(null);
    void loadData();
  }, [loadData, applyLinks]);

  useEffect(() => {
    if (!userId || !supabase) return;
    let subscribed = false;
    const filter = `user_id=eq.${userId}`;
    const channel = supabase
      .channel(`strato-projects-${userId}`)
      .on('postgres_changes', { event: '*', schema: 'public', table: 'projects', filter }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const { id } = payload.old as { id?: string };
          if (id) setProjects((prev) => prev.filter((p) => p.id !== id));
          return;
        }
        const row = payload.new as Project;
        setProjects((prev) =>
          row.deleted_at ? prev.filter((p) => p.id !== row.id) : putProject(prev, row)
        );
      })
      .on('postgres_changes', { event: '*', schema: 'public', table: 'project_items', filter }, (payload) => {
        if (payload.eventType === 'DELETE') {
          const { id } = payload.old as { id?: string };
          if (id) applyLinks((prev) => prev.filter((l) => l.id !== id));
          return;
        }
        applyLinks((prev) => putLink(prev, payload.new as ProjectItem));
      })
      .subscribe((status) => {
        if (status === 'SUBSCRIBED') {
          // Events may have been missed while the socket was down: refetch on every re-subscribe.
          if (subscribed) void loadDataRef.current({ silent: true });
          subscribed = true;
        }
      });

    return () => {
      void supabase.removeChannel(channel);
    };
  }, [supabase, userId, applyLinks]);

  /** Runs a link write after the ones before it. On failure: reload, then throw. */
  const writeLink = useCallback(<T,>(write: () => Promise<T>): Promise<T> => {
    const run = queueRef.current.then(async () => {
      try {
        return await write();
      } catch (err) {
        await loadDataRef.current({ silent: true });
        throw new Error((err as { message?: string }).message || 'Unable to update the board.');
      }
    });
    queueRef.current = run.catch(() => {});
    return run;
  }, []);

  const createProject = useCallback(
    async (input: CreateProjectInput): Promise<Project> => {
      if (!userId || !supabase) throw new Error('Sign in to create a project.');
      const { data, error: insertError } = await supabase
        .from('projects')
        .insert({ name: input.name.trim(), question: input.question?.trim() || null })
        .select('*')
        .single();
      if (insertError) throw new Error(insertError.message);
      setProjects((prev) => putProject(prev, data));
      onNotify(`Project "${data.name}" created`);
      return data;
    },
    [supabase, userId, onNotify]
  );

  const updateProject = useCallback(
    async (projectId: string, patch: ProjectUpdate) => {
      if (!supabase) return;
      setProjects((prev) => prev.map((p) => (p.id === projectId ? { ...p, ...patch } : p)));
      const { error: updateError } = await supabase.from('projects').update(patch).eq('id', projectId);
      if (updateError) {
        await loadData({ silent: true });
        throw new Error(updateError.message);
      }
    },
    [supabase, loadData]
  );

  const deleteProject = useCallback(
    async (projectId: string) => {
      if (!supabase) return;
      setProjects((prev) => prev.filter((p) => p.id !== projectId));
      const { error: deleteError } = await supabase
        .from('projects')
        .update({ deleted_at: new Date().toISOString() })
        .eq('id', projectId);
      if (deleteError) {
        await loadData({ silent: true });
        throw new Error(deleteError.message);
      }
    },
    [supabase, loadData]
  );

  const restoreProject = useCallback(
    async (projectId: string) => {
      if (!supabase) return;
      const { data, error: restoreError } = await supabase
        .from('projects')
        .update({ deleted_at: null })
        .eq('id', projectId)
        .select('*')
        .single();
      if (restoreError) throw new Error(restoreError.message);
      setProjects((prev) => putProject(prev, data));
    },
    [supabase]
  );

  const addToProject = useCallback(
    async (projectId: string, itemId: string, verdict: VerdictId, position: number) => {
      if (!userId || !supabase) return;
      const now = new Date().toISOString();
      // Stands in until the server sends the row, which may be a revived tombstone.
      const draft: ProjectItem = {
        id: crypto.randomUUID(),
        user_id: userId,
        project_id: projectId,
        item_id: itemId,
        verdict,
        position,
        created_at: now,
        updated_at: now,
        deleted_at: null,
        rev: 0,
      };
      applyLinks((prev) => putLink(prev, draft));
      await writeLink(async () => {
        const { data, error: upsertError } = await supabase
          .from('project_items')
          .upsert(
            { project_id: projectId, item_id: itemId, verdict, position, deleted_at: null },
            { onConflict: 'project_id,item_id' }
          )
          .select('*')
          .single();
        if (upsertError) throw upsertError;
        // Keep a move or removal made while this was on its way.
        applyLinks((prev) =>
          prev.map((l) => (sameSlot(l, data) ? { ...data, verdict: l.verdict, position: l.position } : l))
        );
      });
    },
    [supabase, userId, applyLinks, writeLink]
  );

  const moveOnBoard = useCallback(
    async (linkId: string, placement: Placement) => {
      const link = linksRef.current.find((l) => l.id === linkId);
      if (!link || !supabase) return;
      applyLinks((prev) => prev.map((l) => (l.id === linkId ? { ...l, ...placement } : l)));
      await writeLink(async () => {
        const { error: moveError } = await supabase
          .from('project_items')
          .update({ verdict: placement.verdict, position: placement.position })
          .eq('project_id', link.project_id)
          .eq('item_id', link.item_id);
        if (moveError) throw moveError;
      });
    },
    [supabase, applyLinks, writeLink]
  );

  const removeFromProject = useCallback(
    async (linkId: string) => {
      const link = linksRef.current.find((l) => l.id === linkId);
      if (!link || !supabase) return;
      removedRef.current.set(linkId, link);
      applyLinks((prev) => prev.filter((l) => l.id !== linkId));
      await writeLink(async () => {
        const { error: removeError } = await supabase
          .from('project_items')
          .update({ deleted_at: new Date().toISOString() })
          .eq('project_id', link.project_id)
          .eq('item_id', link.item_id);
        if (removeError) throw removeError;
      });
    },
    [supabase, applyLinks, writeLink]
  );

  const restoreLink = useCallback(
    async (linkId: string) => {
      const link = removedRef.current.get(linkId);
      if (!link || !supabase) return;
      applyLinks((prev) => putLink(prev, link));
      await writeLink(async () => {
        const { error: restoreError } = await supabase
          .from('project_items')
          .update({ deleted_at: null })
          .eq('project_id', link.project_id)
          .eq('item_id', link.item_id);
        if (restoreError) throw restoreError;
      });
    },
    [supabase, applyLinks, writeLink]
  );

  const loaded = userId !== null && loadedUserId === userId;
  return {
    projects: loaded ? projects : [],
    links: loaded ? links : [],
    loading: userId !== null && !loaded && !error,
    loadedUserId,
    error,
    reload: loadData,
    createProject,
    updateProject,
    deleteProject,
    restoreProject,
    addToProject,
    moveOnBoard,
    removeFromProject,
    restoreLink,
  };
}
