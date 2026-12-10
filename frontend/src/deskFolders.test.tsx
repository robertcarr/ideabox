/** Desk folders: icons that hold desk items, to tidy the desk. */
import { act, fireEvent, render, renderHook, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it } from 'vitest';
import App from './App';
import { useDesk } from './hooks/useDesk';
import * as api from './lib/api';
import { contentsOf, DESK_ITEM_DRAG_TYPE, deskDropTargetAt, onDesk } from './lib/deskDrop';
import type { DeskItem } from './lib/types';

const base = { ideaId: 'i', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user' as const };
const sticky = (id: string, extra: Partial<DeskItem> = {}) => ({ ...base, id, kind: 'sticky', text: id, color: 'yellow', ...extra }) as DeskItem;
const box = (id: string) => ({ ...base, id, kind: 'collection', title: id }) as DeskItem;

describe('desk folder helpers', () => {
  afterEach(() => {
    document.body.innerHTML = '';
  });

  it('hides tucked-away items from the desk, unless their desk folder is gone', () => {
    const items = [box('c'), sticky('in', { containerId: 'c' }), sticky('orphan', { containerId: 'deleted' }), sticky('out')];
    expect(onDesk(items).map((i) => i.id)).toEqual(['c', 'orphan', 'out']);
    expect(contentsOf(items, 'c').map((i) => i.id)).toEqual(['in']);
  });

  it('targets a desk folder under the pointer, but never nests desk folders', () => {
    document.body.innerHTML = `<article data-item-id="s"></article><div data-collection-item="c"><span id="icon"></span></div>
      <div data-folder-item="f"><span id="files"></span></div>`;
    const at = (id: string) => {
      document.elementsFromPoint = () => [document.getElementById(id)!];
    };
    at('icon');
    expect(deskDropTargetAt(0, 0, sticky('s'))).toEqual({ kind: 'collection', collectionId: 'c' });
    expect(deskDropTargetAt(0, 0, box('other'))).toBeNull();
    // A sticky over a file folder is not a target (only images can be filed there).
    at('files');
    expect(deskDropTargetAt(0, 0, sticky('s'))).toBeNull();
  });
});

describe('useDesk with desk folders', () => {
  async function setup() {
    const idea = await api.createIdea('Folders');
    const hook = renderHook(() => useDesk(idea.id));
    await waitFor(() => expect(hook.result.current.status).toBe('ready'));
    const ids: Record<string, string> = {};
    await act(async () => {
      ids.box = (await hook.result.current.addItem({ kind: 'collection', title: 'Box' }, { x: 300, y: 300 }))!.id;
      ids.note = (await hook.result.current.addItem({ kind: 'sticky', text: 'a', color: 'yellow' }, { x: 10, y: 10 }))!.id;
      ids.other = (await hook.result.current.addItem({ kind: 'collection', title: 'Other' }))!.id;
    });
    return { ...hook, ids, idea };
  }

  it('puts items in, takes them out beside the folder or where dropped, and saves it', async () => {
    const { result, ids, idea } = await setup();
    act(() => void result.current.moveIntoCollection(ids.note, ids.box));
    expect(result.current.items.find((i) => i.id === ids.note)?.containerId).toBe(ids.box);
    expect(result.current.notice).toBe('Put Sticky note: a in Box.');
    await waitFor(async () => expect((await api.listItems(idea.id)).find((i) => i.id === ids.note)?.containerId).toBe(ids.box));

    act(() => result.current.takeOutOfCollection(ids.note));
    expect(result.current.items.find((i) => i.id === ids.note)).toMatchObject({ containerId: undefined, x: 300 + 140 + 24, y: 300 });

    act(() => void result.current.moveIntoCollection(ids.note, ids.box));
    act(() => result.current.takeOutOfCollection(ids.note, { x: 150, y: 60 }));
    expect(result.current.items.find((i) => i.id === ids.note)).toMatchObject({ x: 150, y: 60 });
  });

  it('refuses to nest desk folders', async () => {
    const { result, ids } = await setup();
    let ok = true;
    act(() => {
      ok = result.current.moveIntoCollection(ids.other, ids.box);
    });
    expect(ok).toBe(false);
    expect(result.current.items.find((i) => i.id === ids.other)?.containerId).toBeUndefined();
  });

  it('deleting a desk folder puts what it held back on the desk', async () => {
    const { result, ids } = await setup();
    act(() => void result.current.moveIntoCollection(ids.note, ids.box));
    act(() => result.current.removeItem(ids.box));
    expect(result.current.items.find((i) => i.id === ids.note)).toMatchObject({ containerId: undefined, x: 300, y: 300 });
  });
});

describe('desk folders in the app', () => {
  const open = async () => {
    const user = userEvent.setup();
    render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    const folder = await within(desk).findByRole('article', { name: 'Desk folder: Inspiration' });
    return { user, desk, folder };
  };

  it('shows a folder icon with a count, and hides what is inside from the desk', async () => {
    const { user, desk, folder } = await open();
    expect(within(desk).queryByRole('article', { name: /^Sticky note: Name ideas/ })).not.toBeInTheDocument();
    const icon = within(folder).getByRole('button', { name: 'Open desk folder Inspiration, 1 item' });
    expect(icon).toHaveAttribute('aria-expanded', 'false');

    await user.click(icon);
    expect(within(folder).getByRole('button', { name: /^Close desk folder Inspiration/ })).toHaveAttribute('aria-expanded', 'true');
    expect(within(within(folder).getByRole('list', { name: 'In Inspiration' })).getByText('Sticky note: Name ideas: Sunpack, Daylight')).toBeInTheDocument();
  });

  it('takes an item out with the button', async () => {
    const { user, desk, folder } = await open();
    await user.click(within(folder).getByRole('button', { name: /^Open desk folder/ }));
    await user.click(within(folder).getByRole('button', { name: 'Take out Sticky note: Name ideas: Sunpack, Daylight' }));
    expect(await within(desk).findByRole('article', { name: 'Sticky note: Name ideas: Sunpack, Daylight' })).toBeInTheDocument();
    expect(within(folder).getByRole('button', { name: /0 items$/ })).toBeInTheDocument();
  });

  it('puts an item in from its menu', async () => {
    const { user, desk, folder } = await open();
    await user.click(within(desk).getByRole('button', { name: 'More actions for Sticky note: Check who already sells this!' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Put in Inspiration' }));
    await waitFor(() => expect(within(desk).queryByRole('article', { name: 'Sticky note: Check who already sells this!' })).not.toBeInTheDocument());
    expect(within(folder).getByRole('button', { name: /2 items$/ })).toBeInTheDocument();
  });

  it('drags an item out of the open folder onto the desk', async () => {
    const { user, desk, folder } = await open();
    await user.click(within(folder).getByRole('button', { name: /^Open desk folder/ }));
    const row = within(within(folder).getByRole('list', { name: 'In Inspiration' })).getByText(/Name ideas/).closest('li')!;
    expect(row).toHaveAttribute('draggable', 'true');

    let payload = '';
    fireEvent.dragStart(row, { dataTransfer: { setData: (_t: string, v: string) => (payload = v), effectAllowed: '' } });
    const data: Record<string, string> = { [DESK_ITEM_DRAG_TYPE]: payload };
    const dataTransfer = { types: [DESK_ITEM_DRAG_TYPE], files: [], getData: (t: string) => data[t] ?? '' };
    fireEvent.dragOver(desk, { dataTransfer, clientX: 500, clientY: 400 });
    fireEvent.drop(desk, { dataTransfer, clientX: 500, clientY: 400 });

    expect(await within(desk).findByRole('article', { name: 'Sticky note: Name ideas: Sunpack, Daylight' })).toBeInTheDocument();
  });
});
