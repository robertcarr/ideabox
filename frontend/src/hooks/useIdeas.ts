import { useCallback, useEffect, useRef, useState } from 'react';
import type { DataApi } from '../lib/dataApi';
import { collectGarbage } from '../lib/files';
import type { ID, Idea, LoadStatus } from '../lib/types';
import { useDataApi } from './dataApi';

type IdeaPatch = Partial<Pick<Idea, 'title' | 'tags'>>;
const SAVE_DELAY_MS = 400;

export interface UseIdeas {
  status: LoadStatus;
  ideas: Idea[];
  error: string | null;
  reload: () => void;
  createIdea: (title: string) => Promise<Idea>;
  updateIdea: (id: ID, patch: Partial<Pick<Idea, 'title' | 'tags'>>) => Promise<void>;
  /** Deletes an idea and everything on its desk. Rejects (and keeps it listed) if that fails. */
  deleteIdea: (id: ID) => Promise<void>;
}

/**
 * Deletes stored files that no folder refers to any more, e.g. after a folder
 * item was deleted (its undo window has passed once the app restarts).
 */
async function sweepOrphanFiles(api: DataApi) {
  try {
    const { items } = await api.dashboard();
    const keep = new Set(items.flatMap((i) => (i.kind === 'folder' ? i.entries.flatMap((e) => (e.blobKey ? [e.blobKey] : [])) : [])));
    await collectGarbage(keep);
  } catch {
    // Cleanup is best effort; the app works without it.
  }
}

export function useIdeas(): UseIdeas {
  const api = useDataApi();
  const [status, setStatus] = useState<LoadStatus>('loading');
  const [ideas, setIdeas] = useState<Idea[]>([]);
  const [error, setError] = useState<string | null>(null);

  const reload = useCallback(() => {
    setStatus('loading');
    setError(null);
    api
      .listIdeas()
      .then((list) => {
        setIdeas(list);
        setStatus('ready');
        void sweepOrphanFiles(api);
      })
      .catch((err: Error) => {
        setError(err.message);
        setStatus('error');
      });
  }, [api]);

  useEffect(reload, [reload]);

  const createIdea = useCallback(async (title: string) => {
    const idea = await api.createIdea(title);
    setIdeas((list) => [...list, idea]);
    return idea;
  }, [api]);

  // Typing a title changes it on every key; wait for a pause and send one save per idea.
  const pending = useRef(new Map<ID, { patch: IdeaPatch; timer: ReturnType<typeof setTimeout> }>());
  const flush = useCallback(
    async (id: ID) => {
      const entry = pending.current.get(id);
      if (!entry) return;
      pending.current.delete(id);
      clearTimeout(entry.timer);
      try {
        await api.updateIdea(id, entry.patch);
      } catch (err) {
        setError((err as Error).message);
      }
    },
    [api],
  );
  useEffect(() => {
    const map = pending.current;
    return () => map.forEach((_, id) => void flush(id));
  }, [flush]);

  const updateIdea = useCallback(
    async (id: ID, patch: IdeaPatch) => {
      setIdeas((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
      const previous = pending.current.get(id);
      if (previous) clearTimeout(previous.timer);
      pending.current.set(id, { patch: { ...previous?.patch, ...patch }, timer: setTimeout(() => void flush(id), SAVE_DELAY_MS) });
    },
    [flush],
  );

  const deleteIdea = useCallback(
    async (id: ID) => {
      const queued = pending.current.get(id);
      if (queued) clearTimeout(queued.timer);
      pending.current.delete(id);
      await api.deleteIdea(id);
      setIdeas((list) => list.filter((i) => i.id !== id));
    },
    [api],
  );

  return { status, ideas, error, reload, createIdea, updateIdea, deleteIdea };
}
