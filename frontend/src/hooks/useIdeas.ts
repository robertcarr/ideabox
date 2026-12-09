import { useCallback, useEffect, useState } from 'react';
import * as api from '../lib/api';
import { collectGarbage } from '../lib/files';
import type { ID, Idea, LoadStatus } from '../lib/types';

export interface UseIdeas {
  status: LoadStatus;
  ideas: Idea[];
  error: string | null;
  reload: () => void;
  createIdea: (title: string) => Promise<Idea>;
  updateIdea: (id: ID, patch: Partial<Pick<Idea, 'title' | 'tags'>>) => Promise<void>;
}

/**
 * Deletes stored files that no folder refers to any more, e.g. after a folder
 * item was deleted (its undo window has passed once the app restarts).
 */
async function sweepOrphanFiles() {
  try {
    const items = await api.listAllItems();
    const keep = new Set(items.flatMap((i) => (i.kind === 'folder' ? i.entries.flatMap((e) => (e.blobKey ? [e.blobKey] : [])) : [])));
    await collectGarbage(keep);
  } catch {
    // Cleanup is best effort; the app works without it.
  }
}

export function useIdeas(): UseIdeas {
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
        void sweepOrphanFiles();
      })
      .catch((err: Error) => {
        setError(err.message);
        setStatus('error');
      });
  }, []);

  useEffect(reload, [reload]);

  const createIdea = useCallback(async (title: string) => {
    const idea = await api.createIdea(title);
    setIdeas((list) => [...list, idea]);
    return idea;
  }, []);

  const updateIdea = useCallback(async (id: ID, patch: Partial<Pick<Idea, 'title' | 'tags'>>) => {
    setIdeas((list) => list.map((i) => (i.id === id ? { ...i, ...patch } : i)));
    try {
      await api.updateIdea(id, patch);
    } catch (err) {
      setError((err as Error).message);
    }
  }, []);

  return { status, ideas, error, reload, createIdea, updateIdea };
}
