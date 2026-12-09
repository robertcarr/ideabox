/** The API-backed data layer: versions, removed fields, ordering, and conflicts. */
import { describe, expect, it } from 'vitest';
import { ApiRequestError, type ApiClient } from './http';
import { createRemoteApi } from './remoteApi';

interface Call {
  path: string;
  method: string;
  body: unknown;
}

const sticky = (version: number, extra: object = {}) => ({ id: 'n1', ideaId: 'i1', kind: 'sticky', text: 'hi', color: 'yellow', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user', version, ...extra });

/** A fake server: records calls, answers each with `reply`. */
function fakeServer(reply: (call: Call, n: number) => unknown | Promise<unknown>) {
  const calls: Call[] = [];
  const request = (async (path: string, init: RequestInit = {}) => {
    const call = { path, method: init.method ?? 'GET', body: init.body ? JSON.parse(init.body as string) : undefined };
    calls.push(call);
    return reply(call, calls.length);
  }) as ApiClient;
  return { calls, api: createRemoteApi(request) };
}

describe('remote data API', () => {
  it('hides versions from the app but sends the latest one with each edit', async () => {
    let version = 3;
    const { calls, api } = fakeServer((call) => {
      if (call.method === 'GET') return { items: [sticky(version)] };
      version += 1;
      return { item: sticky(version, { text: 'new' }) };
    });
    const [item] = await api.listItems('i1');
    expect(item).not.toHaveProperty('version');
    await api.updateItem('i1', 'n1', { text: 'new' });
    await api.updateItem('i1', 'n1', { text: 'newer' });
    expect(calls.slice(1).map((c) => c.body)).toEqual([
      { patch: { text: 'new' }, version: 3 },
      { patch: { text: 'newer' }, version: 4 },
    ]);
    expect(calls[1]).toMatchObject({ method: 'PATCH', path: '/ideas/i1/items/n1' });
  });

  it('sends removed fields as null, so the server removes them', async () => {
    const { calls, api } = fakeServer(() => ({ item: sticky(1) }));
    await api.updateItem('i1', 'n1', { containerId: undefined, x: 5 });
    expect(calls[0].body).toEqual({ patch: { containerId: null, x: 5 }, version: undefined });
  });

  it('sends edits to one item strictly in order, even after a failure', async () => {
    const order: string[] = [];
    let release!: () => void;
    const slow = new Promise<void>((r) => (release = r));
    const { api } = fakeServer(async (call, n) => {
      const text = (call.body as { patch: { text: string } }).patch.text;
      order.push(`start ${text}`);
      if (n === 1) {
        await slow;
        order.push(`fail ${text}`);
        throw new ApiRequestError(500, 'internal', 'boom');
      }
      return { item: sticky(n, { text }) };
    });
    const first = api.updateItem('i1', 'n1', { text: 'a' });
    const second = api.updateItem('i1', 'n1', { text: 'b' });
    await new Promise((r) => setTimeout(r, 0));
    expect(order).toEqual(['start a']); // b waits for a
    release();
    await expect(first).rejects.toThrow('boom');
    await expect(second).resolves.toMatchObject({ text: 'b' });
    expect(order).toEqual(['start a', 'fail a', 'start b']);
  });

  it('passes a conflict on as a conflict error', async () => {
    const { api } = fakeServer(() => {
      throw new ApiRequestError(409, 'conflict', 'Changed elsewhere.');
    });
    await expect(api.updateItem('i1', 'n1', { text: 'x' })).rejects.toMatchObject({ status: 409, code: 'conflict' });
  });

  it('loads Home in one call and encodes ids in paths', async () => {
    const { calls, api } = fakeServer((call) => (call.path === '/dashboard' ? { ideas: [], items: [sticky(2)], activity: {} } : null));
    const d = await api.dashboard();
    expect(d.items[0]).not.toHaveProperty('version');
    await api.deleteIdea('a/b');
    expect(calls[1]).toMatchObject({ method: 'DELETE', path: '/ideas/a%2Fb' });
  });
});
