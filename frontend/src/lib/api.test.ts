import { describe, expect, it } from 'vitest';
import * as api from './api';

describe('api (localStorage prototype backend)', () => {
  it('seeds sample ideas on first use and does not re-seed', async () => {
    const ideas = await api.listIdeas();
    expect(ideas.map((i) => i.title)).toEqual(['Solar backpack', 'Tool library', 'Podcast pitch']);

    await api.createIdea('Fourth');
    expect(await api.listIdeas()).toHaveLength(4);
  });

  it('creates an idea with a trimmed title, no tags and an empty desk', async () => {
    const idea = await api.createIdea('  Garden sensor kit ');
    expect(idea.title).toBe('Garden sensor kit');
    expect(idea.tags).toEqual([]);
    expect(await api.listItems(idea.id)).toEqual([]);
  });

  it('falls back to "Untitled idea" for a blank title', async () => {
    expect((await api.createIdea('   ')).title).toBe('Untitled idea');
  });

  it('creates items on top of the stack and persists updates', async () => {
    const idea = await api.createIdea('Desk test');
    const a = await api.createItem(idea.id, { kind: 'sticky', text: 'one', color: 'yellow' });
    const b = await api.createItem(idea.id, { kind: 'sticky', text: 'two', color: 'pink' });
    expect(b.z).toBeGreaterThan(a.z);
    expect(a.createdBy).toBe('user');

    await api.updateItem(idea.id, a.id, { text: 'changed', x: 300 });
    const [saved] = (await api.listItems(idea.id)).filter((i) => i.id === a.id);
    expect(saved).toMatchObject({ text: 'changed', x: 300 });
  });

  it('deletes and restores an item', async () => {
    const idea = await api.createIdea('Undo test');
    const item = await api.createItem(idea.id, { kind: 'goal', title: 'Ship', done: 0, total: 3 });
    await api.deleteItem(idea.id, item.id);
    expect(await api.listItems(idea.id)).toEqual([]);
    await api.restoreItem(item);
    expect(await api.listItems(idea.id)).toEqual([item]);
  });

  it('moves several items in one call', async () => {
    const idea = await api.createIdea('Move test');
    const a = await api.createItem(idea.id, { kind: 'sticky', text: 'a', color: 'yellow' });
    const b = await api.createItem(idea.id, { kind: 'sticky', text: 'b', color: 'yellow' });
    await api.moveItems(idea.id, [
      { id: a.id, x: 10, y: 20 },
      { id: b.id, x: 30, y: 40 },
    ]);
    const items = await api.listItems(idea.id);
    expect(items.map(({ x, y }) => [x, y])).toEqual([
      [10, 20],
      [30, 40],
    ]);
  });

  it('rejects updates to items that do not exist', async () => {
    const idea = await api.createIdea('Missing');
    await expect(api.updateItem(idea.id, 'nope', { x: 1 })).rejects.toBeInstanceOf(api.NotFoundError);
  });

  it('reports a full browser storage as StorageFullError', async () => {
    const idea = await api.createIdea('Full');
    const original = Storage.prototype.setItem;
    Storage.prototype.setItem = () => {
      throw new DOMException('full', 'QuotaExceededError');
    };
    try {
      await expect(api.createItem(idea.id, { kind: 'sticky', text: 'x', color: 'yellow' })).rejects.toBeInstanceOf(api.StorageFullError);
    } finally {
      Storage.prototype.setItem = original;
    }
  });
});
