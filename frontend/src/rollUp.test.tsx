/** Rolling desk items up to a slim strip that keeps their essentials, and the larger picture on hover. */
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import App from './App';
import { HoverPreview } from './components/items/HoverPreview';
import * as api from './lib/api';
import type { DeskItem } from './lib/types';
import { findKind } from './plugins/registry';

const NOW = new Date('2026-12-09T15:00:00');
const base = { id: 'x', ideaId: 'i', x: 0, y: 0, z: 1, rotation: 0, createdBy: 'user' as const };
const essentials = (item: object) => {
  const i = { ...base, ...item } as DeskItem;
  return findKind(i.kind)!.essentials?.(i as never, NOW) ?? [];
};

describe('essentials of rolled-up items', () => {
  it('say what matters for each kind', () => {
    expect(
      essentials({
        kind: 'todos',
        title: 'T',
        todos: [
          { id: '1', text: 'Late one', done: false, due: '2026-12-01' },
          { id: '2', text: 'Done one', done: true },
          { id: '3', text: 'Soon', done: false, due: '2026-12-11' },
        ],
      }),
    ).toEqual(['1 of 3 done', '1 overdue', expect.stringMatching(/^Next: Late one · /)]);
    expect(essentials({ kind: 'goal', title: 'G', done: 2, total: 5 })).toEqual(['2 of 5 done (40%)']);
    expect(essentials({ kind: 'reminder', text: 'Call', at: '2026-12-01T09:00:00Z' })[0]).toMatch(/^Overdue · /);
    expect(essentials({ kind: 'note', title: 'N', html: '<p>Hello <b>there</b></p>' })).toEqual(['Hello there']);
    expect(essentials({ kind: 'sheet', title: 'S', cells: [['a', 'b'], ['c', 'd'], ['e', 'f']] })).toEqual(['3 rows × 2 columns']);
    expect(essentials({ kind: 'link', title: 'Docs', url: 'https://www.example.com/a' })).toEqual(['example.com']);
    expect(essentials({ kind: 'proscons', title: 'P', pros: ['a', ''], cons: [] })).toEqual(['1 pro · 0 cons']);
    expect(findKind('collection')!.collapsible).toBe(false);
  });
});

describe('rolling up on the desk', () => {
  it('rolls a card up to its title and essentials, keeps it that way, and expands it again', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    const desk = await screen.findByRole('region', { name: 'Desk for Solar backpack' });
    const card = await within(desk).findByRole('article', { name: 'To-do list: To-dos (Red)' });
    expect(within(card).getByDisplayValue('Order 20 W flexible panel')).toBeInTheDocument();

    await user.click(within(card).getByRole('button', { name: 'Roll up To-do list: To-dos' }));
    expect(within(card).queryByRole('checkbox')).not.toBeInTheDocument();
    expect(within(card).getByText('1 of 3 done')).toBeInTheDocument();
    expect(within(card).getByText(/^Next: Order 20 W flexible panel/)).toBeInTheDocument();
    const expand = within(card).getByRole('button', { name: 'Expand To-do list: To-dos' });
    expect(expand).toHaveAttribute('aria-expanded', 'false');

    await waitFor(async () => expect((await api.listItems('idea-solar')).find((i) => i.kind === 'todos')?.collapsed).toBe(true));
    unmount();
    render(<App />);
    const again = await within(await screen.findByRole('region', { name: 'Desk for Solar backpack' })).findByRole('article', { name: 'To-do list: To-dos (Red)' });
    await user.click(within(again).getByRole('button', { name: 'Expand To-do list: To-dos' }));
    expect(within(again).getByDisplayValue('Order 20 W flexible panel')).toBeInTheDocument();
  });
});

describe('hover preview', () => {
  it('shows the picture larger on hover and on keyboard focus', async () => {
    const user = userEvent.setup();
    render(
      <HoverPreview src="data:image/png;base64,AAAA">
        <button type="button">Photo</button>
      </HoverPreview>,
    );
    await user.hover(screen.getByRole('button', { name: 'Photo' }));
    const tip = await screen.findByRole('tooltip');
    expect(tip.querySelector('img')).toHaveAttribute('src', 'data:image/png;base64,AAAA');
    await user.unhover(screen.getByRole('button', { name: 'Photo' }));
    await waitFor(() => expect(screen.queryByRole('tooltip')).not.toBeInTheDocument());
    await user.tab();
    expect(await screen.findByRole('tooltip')).toBeInTheDocument();
  });
});
