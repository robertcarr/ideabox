/** Naming desk items from their title bar: notes, folders, and kinds without a title of their own. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import * as api from './lib/api';
import { itemLabel, itemName, renamePatch } from './lib/labels';
import type { DeskItem } from './lib/types';

const base = { id: 'x', ideaId: 'i', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user' as const };

describe('item names', () => {
  it('are the title for kinds that have one, and a name of their own otherwise', () => {
    const note = { ...base, kind: 'note', title: 'The pitch', html: '' } as DeskItem;
    const sticky = { ...base, kind: 'sticky', text: 'Rain cover?', color: 'yellow' } as DeskItem;
    expect(itemName(note)).toBe('The pitch');
    expect(renamePatch(note, '  Plan B ')).toEqual({ title: 'Plan B' });
    expect(itemName(sticky)).toBe('');
    expect(itemLabel(sticky)).toBe('Sticky note: Rain cover?');
    expect(renamePatch(sticky, 'Big question')).toEqual({ name: 'Big question' });
    expect(itemLabel({ ...sticky, name: 'Big question' } as DeskItem)).toBe('Sticky note: Big question');
    expect(renamePatch(sticky, '   ')).toEqual({ name: undefined }); // clears it
  });
});

async function desk() {
  render(<App />);
  return screen.findByRole('region', { name: 'Desk for Solar backpack' });
}

describe('renaming from the title bar', () => {
  it("shows a note's name in its title bar, and clicking it renames the note", async () => {
    const user = userEvent.setup();
    const area = await desk();
    const card = await within(area).findByRole('article', { name: 'Note: The pitch' });
    expect(within(card).queryByRole('textbox', { name: 'Note title' })).not.toBeInTheDocument(); // no second title field

    await user.click(within(card).getByRole('button', { name: 'Rename Note: The pitch' }));
    const field = within(card).getByRole('textbox', { name: 'Name for Note: The pitch' });
    expect(field).toHaveFocus();
    await user.clear(field);
    await user.type(field, 'Elevator pitch{Enter}');
    expect(await within(area).findByRole('article', { name: 'Note: Elevator pitch' })).toBeInTheDocument();
    await waitFor(async () => expect((await api.listItems('idea-solar')).find((i) => i.id === 'item-pitch')).toMatchObject({ title: 'Elevator pitch' }));
  });

  it('renames a folder, and Escape leaves the name as it was', async () => {
    const user = userEvent.setup();
    const area = await desk();
    const card = await within(area).findByRole('article', { name: /^Folder: Research/ });
    await user.click(within(card).getByRole('button', { name: /^Rename Folder: Research/ }));
    await user.type(within(card).getByRole('textbox', { name: /^Name for Folder: Research/ }), 'Nope{Escape}');
    expect(within(card).getByRole('button', { name: /^Rename Folder: Research/ })).toHaveTextContent('Research');

    await user.click(within(card).getByRole('button', { name: /^Rename Folder: Research/ }));
    const field = within(card).getByRole('textbox', { name: /^Name for Folder: Research/ });
    await user.clear(field);
    await user.type(field, 'Market research');
    await user.tab(); // leaving the field saves too
    expect(await within(area).findByRole('article', { name: /^Folder: Market research/ })).toBeInTheDocument();
  });

  it('names a sticky note from the ⋯ menu', async () => {
    const user = userEvent.setup();
    const area = await desk();
    const card = await within(area).findByRole('article', { name: /^Sticky note: What if the panel/ });
    await user.click(within(card).getByRole('button', { name: /^More actions for Sticky note/ }));
    await user.click(await screen.findByRole('menuitem', { name: 'Rename…' }));
    await user.type(within(card).getByRole('textbox', { name: /^Name for Sticky note/ }), 'Rain cover idea{Enter}');
    const named = await within(area).findByRole('article', { name: 'Sticky note: Rain cover idea' });
    expect(within(named).getByText('Rain cover idea')).toBeInTheDocument(); // now shown in its title bar
    await waitFor(async () => expect((await api.listItems('idea-solar')).find((i) => i.id === 'item-raincover')?.name).toBe('Rain cover idea'));
  });
});
