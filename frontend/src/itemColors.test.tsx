/** Coloring desk items to group and highlight them. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import * as api from './lib/api';

describe('item colors', () => {
  it('colors an item from its menu, names the color, keeps it, and clears it', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    const card = await within(desk).findByRole('article', { name: 'Spreadsheet: Parts budget' });
    // The demo desk starts with colored examples, their color part of their names.
    expect(within(desk).getByRole('article', { name: 'To-do list: To-dos (Red)' })).toBeInTheDocument();
    expect(within(desk).getByRole('article', { name: 'Folder: Research (Blue)' })).toBeInTheDocument();
    expect(within(desk).getByRole('article', { name: 'Sketch: How the power flows (Gold)' })).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'More actions for Spreadsheet: Parts budget' }));
    await user.click(screen.getByRole('menuitem', { name: 'Color…' }));
    const palette = screen.getByRole('menu', { name: 'Color for Spreadsheet: Parts budget' });
    expect(within(palette).getAllByRole('menuitemradio').map((m) => m.textContent)).toEqual(['No color', 'Red', 'Gold', 'Green', 'Blue', 'Purple', 'Pink']);
    expect(within(palette).getByRole('menuitemradio', { name: 'No color' })).toHaveAttribute('aria-checked', 'true');
    await user.click(within(palette).getByRole('menuitemradio', { name: 'Blue' }));

    // The color's name is part of the item's label, so the grouping does not rely on seeing color.
    expect(await within(desk).findByRole('article', { name: 'Spreadsheet: Parts budget (Blue)' })).toBeInTheDocument();
    await waitFor(async () => expect((await api.listItems('idea-solar')).find((i) => i.kind === 'sheet')?.accent).toBe('blue'));

    unmount();
    render(<App />);
    const again = await within(await screen.findByRole('region', { name: 'Desk for Solar backpack' })).findByRole('article', { name: 'Spreadsheet: Parts budget (Blue)' });
    await user.click(within(again).getByRole('button', { name: 'More actions for Spreadsheet: Parts budget' }));
    await user.click(screen.getByRole('menuitem', { name: 'Color…' }));
    expect(screen.getByRole('menuitemradio', { name: 'Blue' })).toHaveAttribute('aria-checked', 'true');
    await user.click(screen.getByRole('menuitemradio', { name: 'No color' }));
    expect(await screen.findByRole('article', { name: 'Spreadsheet: Parts budget' })).toBeInTheDocument();
    await waitFor(async () => expect((await api.listItems('idea-solar')).find((i) => i.kind === 'sheet')?.accent).toBeUndefined());
  });
});
