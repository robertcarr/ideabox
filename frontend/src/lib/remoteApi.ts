/**
 * The DataApi backed by the Ideaboard HTTP API.
 *
 * It keeps each item's version to itself: edits are sent with the version they were based
 * on, so the server refuses an edit made to an out-of-date copy (409) instead of silently
 * overwriting someone else's change. Edits to one item are sent one at a time, in order,
 * so a fast typist never races their own previous save.
 */
import type { DataApi, Dashboard } from './dataApi';
import type { ApiClient } from './http';
import type { DeskItem, ID, Idea } from './types';

type WireItem = DeskItem & { version?: number };

const path = (part: string) => encodeURIComponent(part);

export function createRemoteApi(request: ApiClient): DataApi {
  const versions = new Map<ID, number>();
  const queues = new Map<ID, Promise<unknown>>();

  /** The item without its version (which this module tracks), remembering the version. */
  const fromWire = (raw: WireItem): DeskItem => {
    const { version, ...item } = raw;
    if (typeof version === 'number') versions.set(item.id, version);
    return item as DeskItem;
  };

  /** Runs `task` after any earlier request for the same item has finished. */
  const inOrder = <T>(id: ID, task: () => Promise<T>): Promise<T> => {
    const previous = queues.get(id) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(task);
    queues.set(
      id,
      next.catch(() => undefined),
    );
    return next;
  };

  /** JSON drops undefined; send null instead so "remove this field" reaches the server. */
  const toWire = (patch: object) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v]));

  const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

  return {
    mode: 'remote',
    listIdeas: async () => (await request<{ ideas: Idea[] }>('/ideas')).ideas,
    createIdea: async (title) => (await request<{ idea: Idea }>('/ideas', json('POST', { title }))).idea,
    // An undefined priority means "clear it": send null, which JSON keeps.
    updateIdea: async (id, patch) => (await request<{ idea: Idea }>(`/ideas/${path(id)}`, json('PATCH', toWire(patch)))).idea,
    deleteIdea: async (id) => {
      await request(`/ideas/${path(id)}`, json('DELETE'));
    },
    listItems: async (ideaId) => (await request<{ items: WireItem[] }>(`/ideas/${path(ideaId)}/items`)).items.map(fromWire),
    createItem: async (ideaId, input) => fromWire((await request<{ item: WireItem }>(`/ideas/${path(ideaId)}/items`, json('POST', input))).item),
    restoreItem: (item) =>
      inOrder(item.id, async () => fromWire((await request<{ item: WireItem }>(`/ideas/${path(item.ideaId)}/items/${path(item.id)}`, json('PUT', item))).item)),
    updateItem: (ideaId, id, patch) =>
      inOrder(id, async () => {
        const body = { patch: toWire(patch), version: versions.get(id) };
        return fromWire((await request<{ item: WireItem }>(`/ideas/${path(ideaId)}/items/${path(id)}`, json('PATCH', body))).item);
      }),
    moveItems: async (ideaId, moves) => {
      const res = await request<{ items: WireItem[] }>(`/ideas/${path(ideaId)}/moves`, json('POST', { moves }));
      res.items.forEach(fromWire);
    },
    deleteItem: (ideaId, id) =>
      inOrder(id, async () => {
        await request(`/ideas/${path(ideaId)}/items/${path(id)}`, json('DELETE'));
        versions.delete(id);
      }),
    dashboard: async (): Promise<Dashboard> => {
      const d = await request<Omit<Dashboard, 'items'> & { items: WireItem[] }>('/dashboard');
      return { ...d, items: d.items.map(fromWire) };
    },
  };
}
