import { act, renderHook, waitFor } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import * as api from '../lib/api';
import { desk } from '../theme/tokens';
import { clampToDesk, useDesk } from './useDesk';

async function setup() {
  const idea = await api.createIdea('Hook test');
  const hook = renderHook(() => useDesk(idea.id));
  await waitFor(() => expect(hook.result.current.status).toBe('ready'));
  return { idea, ...hook };
}

describe('clampToDesk', () => {
  it('keeps items on the desk', () => {
    // Clear of the toolbar on the left, so the handle can always be reached.
    expect(clampToDesk({ kind: 'sticky' }, -50, -10)).toEqual({ x: desk.toolbarGutter, y: 0 });
    expect(clampToDesk({ kind: 'sticky' }, 10, 5)).toEqual({ x: desk.toolbarGutter, y: 5 });
    expect(clampToDesk({ kind: 'sticky' }, 99_999, 99_999)).toEqual({
      x: desk.width - desk.itemWidth.sticky,
      y: desk.height - 80,
    });
  });
});

describe('useDesk', () => {
  it('loads the seeded desk', async () => {
    const { result } = renderHook(() => useDesk('idea-solar'));
    expect(result.current.status).toBe('loading');
    await waitFor(() => expect(result.current.status).toBe('ready'));
    expect(result.current.items.length).toBeGreaterThan(0);
  });

  it('adds, moves and persists an item', async () => {
    const { idea, result } = await setup();
    let id = '';
    await act(async () => {
      id = (await result.current.addItem({ kind: 'sticky', text: 'hi', color: 'yellow' }, { x: 40, y: 50 }))!.id;
    });
    act(() => result.current.moveItem(id, 200, 210));
    expect(result.current.items[0]).toMatchObject({ x: 200, y: 210 });
    await waitFor(async () => expect((await api.listItems(idea.id))[0]).toMatchObject({ x: 200, y: 210 }));
  });

  it('deletes with undo', async () => {
    const { idea, result } = await setup();
    let id = '';
    await act(async () => {
      id = (await result.current.addItem({ kind: 'goal', title: 'G', done: 0, total: 2 }))!.id;
    });
    act(() => result.current.removeItem(id));
    expect(result.current.items).toHaveLength(0);
    expect(result.current.lastRemoved?.id).toBe(id);
    act(() => result.current.undoRemove());
    expect(result.current.items.map((i) => i.id)).toEqual([id]);
    await waitFor(async () => expect(await api.listItems(idea.id)).toHaveLength(1));
  });

  it('adds assistant output only as pending suggestions, which can be kept or discarded', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.addSuggestions(
        [
          { kind: 'sticky', text: 'a', color: 'green' },
          { kind: 'sticky', text: 'b', color: 'green' },
        ],
        { x: 100, y: 100 },
      );
    });
    const [a, b] = result.current.items;
    expect(a).toMatchObject({ pending: true, createdBy: 'assistant' });
    act(() => result.current.keepItem(a.id));
    act(() => result.current.discardItem(b.id));
    expect(result.current.items).toHaveLength(1);
    expect(result.current.items[0].pending).toBe(false);
  });

  it('files an image into a folder (or a subfolder) and takes it off the desk', async () => {
    const { idea, result } = await setup();
    let imageId = '';
    let folderId = '';
    const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
    await act(async () => {
      imageId = (await result.current.addItem({ kind: 'image', src: png, alt: 'Pasted image', caption: 'Strap sketch', naturalWidth: 1, naturalHeight: 1 }))!.id;
      folderId = (await result.current.addItem({
        kind: 'folder',
        title: 'Research',
        entries: [{ id: 'sub', parentId: null, type: 'folder', name: 'Sketches', createdAt: '2026-01-01' }],
      }))!.id;
    });

    let ok = false;
    await act(async () => {
      ok = await result.current.moveIntoFolder(imageId, { folderItemId: folderId, parentId: 'sub' });
    });
    expect(ok).toBe(true);
    expect(result.current.items.map((i) => i.id)).toEqual([folderId]);
    const folder = result.current.items[0];
    if (folder.kind !== 'folder') throw new Error('expected a folder');
    expect(folder.entries.find((e) => e.type === 'file')).toMatchObject({ name: 'Strap sketch.png', parentId: 'sub', mime: 'image/png' });
    expect(result.current.notice).toBe('Moved Strap sketch.png into Sketches.');
    await waitFor(async () => expect((await api.listItems(idea.id)).map((i) => i.id)).toEqual([folderId]));
  });

  it('refuses to file things that are not images', async () => {
    const { result } = await setup();
    let stickyId = '';
    let folderId = '';
    await act(async () => {
      stickyId = (await result.current.addItem({ kind: 'sticky', text: 'x', color: 'yellow' }))!.id;
      folderId = (await result.current.addItem({ kind: 'folder', title: 'F', entries: [] }))!.id;
    });
    let ok = true;
    await act(async () => {
      ok = await result.current.moveIntoFolder(stickyId, { folderItemId: folderId, parentId: null });
    });
    expect(ok).toBe(false);
    expect(result.current.items).toHaveLength(2);
  });

  it('brings an item to the front', async () => {
    const { result } = await setup();
    await act(async () => {
      await result.current.addItem({ kind: 'sticky', text: 'bottom', color: 'yellow' });
      await result.current.addItem({ kind: 'sticky', text: 'top', color: 'yellow' });
    });
    const bottom = result.current.items[0];
    act(() => result.current.bringToFront(bottom.id));
    const z = result.current.items.map((i) => i.z);
    expect(result.current.items[0].z).toBe(Math.max(...z));
  });
});
