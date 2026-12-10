/** Snapping desk items to the grid, and keeping every item's handle clear of the desk toolbar. */
import { ThemeProvider } from '@mui/material';
import { fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import App from './App';
import { DeskItemFrame } from './components/desk/DeskItemFrame';
import { GridSnapContext } from './hooks/deskGrid';
import { placeOnDesk, snapToGrid } from './hooks/useDesk';
import type { StickyItem } from './lib/types';
import { theme } from './theme/theme';
import { desk } from './theme/tokens';

const sticky: StickyItem = { id: 's1', ideaId: 'i1', kind: 'sticky', text: 'Hi', color: 'yellow', x: 203, y: 101, z: 1, rotation: 0, createdBy: 'user' };
// jsdom has no pointer capture; the frame calls it when a drag starts.
beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => {};
});

const onGrid = (n: number) => (n - desk.dotSpacing / 2) % desk.dotSpacing === 0;

function frame(item: StickyItem, snap: boolean) {
  const onMove = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <GridSnapContext.Provider value={snap}>
        <DeskItemFrame item={item} label="Sticky note: Hi" onMove={onMove} onActivate={vi.fn()} onRemove={vi.fn()} onKeep={vi.fn()} onDiscard={vi.fn()}>
          <p>body</p>
        </DeskItemFrame>
      </GridSnapContext.Provider>
    </ThemeProvider>,
  );
  return { onMove, handle: screen.getByRole('button', { name: 'Move Sticky note: Hi' }), card: screen.getByRole('article') };
}

describe('the grid', () => {
  it('snaps positions to the nearest dot, and the toolbar gutter is on the grid', () => {
    expect(snapToGrid({ x: 203, y: 101 })).toEqual({ x: 204, y: 108 });
    expect(snapToGrid({ x: 0, y: 0 })).toEqual({ x: 12, y: 12 });
    expect(onGrid(desk.toolbarGutter)).toBe(true);
    expect(placeOnDesk({ kind: 'sticky' }, 203, 101, false)).toEqual({ x: 203, y: 101 });
    expect(placeOnDesk({ kind: 'sticky' }, 5, 101, true)).toEqual({ x: desk.toolbarGutter, y: 108 });
  });

  it('moves items a grid square at a time from the keyboard when snapping is on', async () => {
    const user = userEvent.setup();
    const { onMove, handle } = frame(sticky, true);
    handle.focus();
    await user.keyboard('{ArrowRight}');
    expect(onMove).toHaveBeenLastCalledWith('s1', 228, 108);
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(onMove).toHaveBeenLastCalledWith('s1', 204, 204);
  });

  it('snaps while dragging when on, and places freely when off', () => {
    for (const snap of [true, false]) {
      const { onMove, handle } = frame(sticky, snap);
      fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 0, clientY: 0 });
      fireEvent.pointerMove(handle, { pointerId: 1, clientX: 50, clientY: 33 });
      fireEvent.pointerUp(handle, { pointerId: 1 });
      expect(onMove).toHaveBeenLastCalledWith('s1', ...(snap ? [252, 132] : [253, 134]));
      document.body.innerHTML = '';
    }
  });
});

describe('the toolbar never covers a handle', () => {
  it('stops a dragged item at the gutter beside the toolbar', () => {
    const { onMove, handle, card } = frame(sticky, false);
    fireEvent.pointerDown(handle, { button: 0, pointerId: 1, clientX: 300, clientY: 0 });
    fireEvent.pointerMove(handle, { pointerId: 1, clientX: 0, clientY: 0 });
    expect(card).toHaveStyle({ left: `${desk.toolbarGutter}px` });
    fireEvent.pointerUp(handle, { pointerId: 1 });
    expect(onMove).toHaveBeenLastCalledWith('s1', desk.toolbarGutter, 101);
  });

  it('shows items saved under the toolbar beside it instead', () => {
    const { card } = frame({ ...sticky, x: 0 }, false);
    expect(card).toHaveStyle({ left: `${desk.toolbarGutter}px` });
  });
});

describe('the snap toggle', () => {
  it('is on the desk toolbar, off at first, and remembered', async () => {
    localStorage.removeItem('ideaboard:v1:gridSnap');
    const user = userEvent.setup();
    const { unmount } = render(<App />);
    const toolbar = await screen.findByRole('toolbar', { name: 'Add to desk' });
    const toggle = within(toolbar).getByRole('button', { name: 'Snap to grid' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
    unmount();

    render(<App />);
    const again = await screen.findByRole('button', { name: 'Snap to grid' });
    expect(again).toHaveAttribute('aria-pressed', 'true');
    localStorage.removeItem('ideaboard:v1:gridSnap');
  });
});
