/** Resizing desk items: by dragging the right edge, from the keyboard, back to the usual width. */
import { ThemeProvider } from '@mui/material';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import App from './App';
import { DeskItemFrame } from './components/desk/DeskItemFrame';
import { GridSnapContext } from './hooks/deskGrid';
import type { TodosItem } from './lib/types';
import { findKind, widthOf } from './plugins/registry';
import { theme } from './theme/theme';
import { desk } from './theme/tokens';

beforeAll(() => {
  Element.prototype.setPointerCapture ??= () => {};
});

const todos: TodosItem = { id: 't1', ideaId: 'i1', kind: 'todos', title: 'To-dos', todos: [], x: 200, y: 100, z: 1, rotation: 0, createdBy: 'user' };

function frame(item: TodosItem = todos, { snap = false, collapsed = false } = {}) {
  const onResize = vi.fn();
  render(
    <ThemeProvider theme={theme}>
      <GridSnapContext.Provider value={snap}>
        <DeskItemFrame item={item} label="To-do list: To-dos" collapsed={collapsed} onResize={onResize} onMove={vi.fn()} onActivate={vi.fn()} onRemove={vi.fn()} onKeep={vi.fn()} onDiscard={vi.fn()}>
          <p>body</p>
        </DeskItemFrame>
      </GridSnapContext.Provider>
    </ThemeProvider>,
  );
  return { onResize, grip: screen.queryByRole('button', { name: 'Resize To-do list: To-dos' }), card: screen.getByRole('article') };
}

describe('resizing an item', () => {
  it('uses a resized width everywhere widths are used, and desk folders keep theirs', () => {
    expect(widthOf(todos)).toBe(desk.itemWidth.todos);
    expect(widthOf({ ...todos, width: 500 })).toBe(500);
    expect(findKind('collection')!.resizable).toBe(false);
  });

  it('widens and narrows by dragging the right edge, within limits', () => {
    const { onResize, grip, card } = frame();
    expect(card).toHaveStyle({ width: `${desk.itemWidth.todos}px` });
    fireEvent.pointerDown(grip!, { button: 0, pointerId: 1, clientX: 500 });
    fireEvent.pointerMove(grip!, { pointerId: 1, clientX: 650 });
    expect(card).toHaveStyle({ width: `${desk.itemWidth.todos + 150}px` }); // live while dragging
    fireEvent.pointerUp(grip!, { pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(desk.itemWidth.todos + 150);

    fireEvent.pointerDown(grip!, { button: 0, pointerId: 1, clientX: 500 });
    fireEvent.pointerMove(grip!, { pointerId: 1, clientX: -5000 });
    fireEvent.pointerUp(grip!, { pointerId: 1 });
    expect(onResize).toHaveBeenLastCalledWith(desk.itemMinWidth);
  });

  it('keeps to the grid when snapping is on', () => {
    const { onResize, grip } = frame(todos, { snap: true });
    fireEvent.pointerDown(grip!, { button: 0, pointerId: 1, clientX: 0 });
    fireEvent.pointerMove(grip!, { pointerId: 1, clientX: 50 });
    fireEvent.pointerUp(grip!, { pointerId: 1 });
    expect(onResize.mock.calls[0][0] % desk.dotSpacing).toBe(0);
  });

  it('resizes from the keyboard, and goes back to the usual width with Home or the menu', async () => {
    const user = userEvent.setup();
    const { onResize, grip } = frame({ ...todos, width: 480 });
    grip!.focus();
    await user.keyboard('{ArrowRight}');
    expect(onResize).toHaveBeenLastCalledWith(480 + desk.resizeStep);
    await user.keyboard('{Shift>}{ArrowLeft}{/Shift}');
    expect(onResize).toHaveBeenLastCalledWith(480 - desk.resizeStep * 4);
    await user.keyboard('{Home}');
    expect(onResize).toHaveBeenLastCalledWith(undefined);

    await user.click(screen.getByRole('button', { name: 'More actions for To-do list: To-dos' }));
    await user.click(await screen.findByRole('menuitem', { name: 'Reset width' }));
    expect(onResize).toHaveBeenCalledTimes(4);
  });

  it('has no resize handle while rolled up', () => {
    expect(frame(todos, { collapsed: true }).grip).toBeNull();
  });
});

describe('resizing on the desk', () => {
  it('gives every resizable card a described resize handle and saves its width', async () => {
    const user = userEvent.setup();
    render(<App />);
    const grip = await screen.findByRole('button', { name: 'Resize To-do list: To-dos' });
    expect(grip).toHaveAccessibleDescription(/left and right arrow keys/);
    expect(screen.queryByRole('button', { name: /^Resize Desk folder/ })).not.toBeInTheDocument();
    const card = screen.getByRole('article', { name: 'To-do list: To-dos (Red)' });
    grip.focus();
    await user.keyboard('{ArrowRight}');
    expect(card).toHaveStyle({ width: `${desk.itemWidth.todos + desk.resizeStep}px` });
  });
});
