import { ThemeProvider } from '@mui/material';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import type { StickyItem } from '../../lib/types';
import { theme } from '../../theme/theme';
import { desk } from '../../theme/tokens';
import { DeskItemFrame } from './DeskItemFrame';

const sticky: StickyItem = {
  id: 's1',
  ideaId: 'i1',
  kind: 'sticky',
  text: 'Hello',
  color: 'yellow',
  x: 100,
  y: 100,
  z: 1,
  rotation: 0,
  createdBy: 'user',
};

function setup(item: StickyItem = sticky) {
  const handlers = { onMove: vi.fn(), onActivate: vi.fn(), onRemove: vi.fn(), onKeep: vi.fn(), onDiscard: vi.fn() };
  render(
    <ThemeProvider theme={theme}>
      <DeskItemFrame item={item} label="Sticky note: Hello" {...handlers}>
        <p>body</p>
      </DeskItemFrame>
    </ThemeProvider>,
  );
  return handlers;
}

describe('DeskItemFrame', () => {
  it('moves with the arrow keys, further with Shift', async () => {
    const user = userEvent.setup();
    const { onMove } = setup();
    screen.getByRole('button', { name: 'Move Sticky note: Hello' }).focus();
    await user.keyboard('{ArrowRight}');
    expect(onMove).toHaveBeenLastCalledWith('s1', 100 + desk.keyboardStep, 100);
    await user.keyboard('{Shift>}{ArrowUp}{/Shift}');
    expect(onMove).toHaveBeenLastCalledWith('s1', 100, 100 - desk.keyboardBigStep);
  });

  it('deletes with the Delete key and from the menu', async () => {
    const user = userEvent.setup();
    const { onRemove } = setup();
    screen.getByRole('button', { name: 'Move Sticky note: Hello' }).focus();
    await user.keyboard('{Delete}');
    expect(onRemove).toHaveBeenCalledWith('s1');

    await user.click(screen.getByRole('button', { name: 'More actions for Sticky note: Hello' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Delete' }));
    expect(onRemove).toHaveBeenCalledTimes(2);
  });

  it('shows Keep and Discard on assistant suggestions', async () => {
    const user = userEvent.setup();
    const { onKeep, onDiscard } = setup({ ...sticky, pending: true, createdBy: 'assistant', reason: 'Because.' });
    expect(screen.getByRole('article', { name: 'Suggestion. Sticky note: Hello' })).toBeInTheDocument();
    expect(screen.getByText('Because.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Keep' }));
    await user.click(screen.getByRole('button', { name: 'Discard' }));
    expect(onKeep).toHaveBeenCalledWith('s1');
    expect(onDiscard).toHaveBeenCalledWith('s1');
  });
});
