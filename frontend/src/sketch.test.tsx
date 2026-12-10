/** The Sketch item: drawing, diagram shapes, text, editing, undo, and what the AI and rolled-up view see. */
import { ThemeProvider } from '@mui/material';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { useState } from 'react';
import { describe, expect, it } from 'vitest';
import type { DeskItemPatch } from './lib/types';
import { findKind } from './plugins/registry';
import { describeShapes, penPath, simplify, sketchThumbnail, sketchWords } from './plugins/sketch/shapes';
import { SketchBody } from './plugins/sketch/SketchBody';
import type { SketchItem, SketchShape } from './plugins/sketch/types';
import { theme } from './theme/theme';

const base = {
  id: 'sk',
  ideaId: 'i',
  x: 0,
  y: 0,
  z: 1,
  rotation: 0,
  createdBy: 'user' as const,
};
const DIAGRAM: SketchShape[] = [
  {
    id: 'a',
    type: 'box',
    color: 'blue',
    x: 40,
    y: 40,
    w: 120,
    h: 64,
    text: 'Customer',
  },
  {
    id: 'b',
    type: 'oval',
    color: 'ink',
    x: 300,
    y: 40,
    w: 120,
    h: 64,
    text: 'Shop',
  },
  { id: 'c', type: 'arrow', color: 'red', x1: 160, y1: 72, x2: 300, y2: 72 },
  {
    id: 'd',
    type: 'text',
    color: 'ink',
    x: 40,
    y: 200,
    text: 'Orders <by> phone',
  },
];
const sketchItem = (shapes: SketchShape[] = [], title = 'Order flow'): SketchItem => ({ ...base, kind: 'sketch', title, shapes });

describe('sketch shapes', () => {
  it('describes a diagram and lists its words top to bottom', () => {
    expect(describeShapes(DIAGRAM)).toBe('1 box, 1 oval, 1 arrow');
    expect(describeShapes([...DIAGRAM, { ...DIAGRAM[0], id: 'z' }])).toBe('2 boxes, 1 oval, 1 arrow');
    expect(sketchWords(DIAGRAM)).toEqual(['Customer', 'Shop', 'Orders <by> phone']);
  });

  it('simplifies strokes and draws them as a smooth path', () => {
    expect(simplify([0, 0, 0.5, 0.5, 1, 1, 10, 10, 10.2, 10.1])).toEqual([0, 0, 10, 10, 10.2, 10.1]);
    expect(penPath([5, 5])).toBe('M5 5l0.01 0');
    expect(penPath([0, 0, 10, 10, 20, 0])).toMatch(/^M0 0Q10 10 15 5L20 0$/);
  });

  it('makes a self-contained thumbnail with its text escaped', () => {
    expect(sketchThumbnail([])).toBeUndefined();
    const svg = decodeURIComponent(sketchThumbnail(DIAGRAM)!.split(',')[1]);
    expect(svg).toContain('<rect x="40" y="40"');
    expect(svg).toContain('Orders &lt;by&gt; phone');
    expect(svg).not.toContain('<by>');
  });

  it('gives the AI, the label and the rolled-up view what they need', () => {
    const def = findKind('sketch')!;
    const item = sketchItem(DIAGRAM);
    expect(def.summary(item as never)).toBe('Order flow');
    expect(def.toText(item as never)).toBe('Order flow\nA sketch: 1 box, 1 oval, 1 arrow.\nWritten on it: Customer; Shop; Orders <by> phone');
    expect(def.essentials!(item as never, new Date())).toEqual(['1 box, 1 oval, 1 arrow']);
    expect(def.essentials!(sketchItem() as never, new Date())).toEqual(['Empty sketch']);
    expect(def.thumbnail!(item as never)).toMatch(/^data:image\/svg\+xml/);
    expect(def.create!(new Date())).toEqual({
      kind: 'sketch',
      title: '',
      shapes: [],
    });
  });
});

/** The editor with its item kept in state, as the desk would. */
function Harness({ initial, changes }: { initial: SketchItem; changes: DeskItemPatch[] }) {
  const [item, setItem] = useState(initial);
  return (
    <ThemeProvider theme={theme}>
      <SketchBody
        item={item}
        onChange={(patch) => {
          changes.push(patch);
          setItem((i) => ({ ...i, ...patch }) as SketchItem);
        }}
      />
      <pre data-testid="shapes">{JSON.stringify(item.shapes)}</pre>
    </ThemeProvider>
  );
}

const setup = (shapes: SketchShape[] = []) => {
  const changes: DeskItemPatch[] = [];
  render(<Harness initial={sketchItem(shapes)} changes={changes} />);
  const canvas = screen.getByRole('application', { name: /^Drawing canvas/ });
  const shapesNow = () => JSON.parse(screen.getByTestId('shapes').textContent!) as SketchShape[];
  return { canvas, changes, shapesNow };
};

/** A pointer drag across the canvas (in jsdom the canvas maps 1 px to 1 unit). */
const drag = (el: Element, points: [number, number][], target: Element = el) => {
  const [first, ...rest] = points;
  fireEvent.pointerDown(target, {
    button: 0,
    pointerId: 1,
    clientX: first[0],
    clientY: first[1],
  });
  for (const [x, y] of rest) fireEvent.pointerMove(el, { pointerId: 1, clientX: x, clientY: y });
  fireEvent.pointerUp(el, { pointerId: 1 });
};
const tool = (name: string) => screen.getByRole('button', { name });

describe('drawing on a sketch', () => {
  it('draws with the pen, then a box, an arrow and text, and saves each as a shape', async () => {
    const user = userEvent.setup();
    const { canvas, shapesNow } = setup();
    expect(canvas).toHaveAccessibleName('Drawing canvas: empty');
    expect(tool('Pen')).toHaveAttribute('aria-pressed', 'true');

    drag(canvas, [
      [10, 10],
      [40, 40],
      [80, 20],
    ]);
    expect(shapesNow()).toEqual([
      expect.objectContaining({
        type: 'pen',
        color: 'ink',
        points: [10, 10, 40, 40, 80, 20],
      }),
    ]);

    await user.click(tool('Box'));
    await user.click(tool('Blue'));
    drag(canvas, [
      [300, 200],
      [200, 150],
    ]);
    expect(shapesNow()[1]).toMatchObject({
      type: 'box',
      color: 'blue',
      x: 200,
      y: 150,
      w: 100,
      h: 50,
    });

    await user.click(tool('Arrow'));
    drag(canvas, [
      [100, 300],
      [103, 302],
    ]); // too short: ignored
    drag(canvas, [
      [100, 300],
      [250, 300],
    ]);
    expect(shapesNow()).toHaveLength(3);
    expect(shapesNow()[2]).toMatchObject({
      type: 'arrow',
      x1: 100,
      y1: 300,
      x2: 250,
      y2: 300,
    });

    await user.click(tool('Text'));
    fireEvent.pointerDown(canvas, { button: 0, clientX: 50, clientY: 330 });
    const field = screen.getByRole('textbox', { name: 'Text on the sketch' });
    await user.type(field, 'Launch plan{Enter}');
    expect(shapesNow()[3]).toMatchObject({
      type: 'text',
      x: 50,
      y: 330,
      text: 'Launch plan',
      color: 'blue',
    });
    expect(canvas).toHaveAccessibleName('Drawing canvas: 1 box, 1 arrow, 1 drawing. Words: Launch plan');
  });

  it('drops a standard box on a click and labels it on double-click', async () => {
    const user = userEvent.setup();
    const { canvas, shapesNow } = setup();
    await user.click(tool('Box'));
    drag(canvas, [[300, 190]]);
    expect(shapesNow()[0]).toMatchObject({
      type: 'box',
      x: 240,
      y: 158,
      w: 120,
      h: 64,
    });

    await user.click(tool('Select and move'));
    const box = canvas.querySelector('[data-shape-id] rect')!;
    fireEvent.doubleClick(box);
    await user.type(screen.getByRole('textbox', { name: 'Shape label' }), 'Supplier{Enter}');
    expect(shapesNow()[0]).toMatchObject({ type: 'box', text: 'Supplier' });
  });

  it('selects, moves, recolors and deletes shapes', async () => {
    const user = userEvent.setup();
    const { canvas, shapesNow } = setup(DIAGRAM);
    await user.click(tool('Select and move'));
    const customer = canvas.querySelector('[data-shape-id="a"] rect')!;
    drag(
      canvas,
      [
        [50, 50],
        [70, 60],
      ],
      customer,
    );
    expect(shapesNow()[0]).toMatchObject({ x: 60, y: 50 });
    expect(screen.getByRole('status')).toHaveTextContent('Selected: blue box "Customer"');

    await user.click(tool('Red'));
    expect(shapesNow()[0].color).toBe('red');

    canvas.focus();
    await user.keyboard('{ArrowRight}{Delete}');
    expect(shapesNow().map((s) => s.id)).toEqual(['b', 'c', 'd']);
  });

  it('erases what it is dragged over, and undo and redo bring it back', async () => {
    const user = userEvent.setup();
    const { canvas, shapesNow } = setup(DIAGRAM);
    await user.click(tool('Eraser'));
    drag(canvas, [[0, 0]], canvas.querySelector('[data-shape-id="c"] line')!);
    expect(shapesNow().map((s) => s.id)).toEqual(['a', 'b', 'd']);

    await user.click(tool('Clear the sketch'));
    expect(shapesNow()).toEqual([]);
    await user.click(tool('Undo'));
    await user.click(tool('Undo'));
    expect(shapesNow()).toHaveLength(4);
    canvas.focus();
    await user.keyboard('{Control>}{Shift>}z{/Shift}{/Control}');
    expect(shapesNow()).toHaveLength(3);
  });

  it('works from the keyboard: pick a tool, add a shape, step through shapes', async () => {
    const user = userEvent.setup();
    const { canvas, shapesNow } = setup();
    canvas.focus();
    await user.keyboard('o{Enter}');
    expect(shapesNow()[0]).toMatchObject({ type: 'oval', x: 240, y: 158 });
    expect(tool('Select and move')).toHaveAttribute('aria-pressed', 'true');
    await user.keyboard('{Enter}');
    await user.keyboard('Idea{Enter}');
    expect(shapesNow()[0]).toMatchObject({ type: 'oval', text: 'Idea' });

    await user.keyboard('a{Enter}');
    await user.keyboard('n');
    expect(screen.getByRole('status')).toHaveTextContent('Selected: black oval "Idea"');
    await user.keyboard('{Shift>}{ArrowDown}{/Shift}');
    expect(shapesNow()[0]).toMatchObject({ y: 178 });
  });

  it('titles the sketch', async () => {
    const changes: DeskItemPatch[] = [];
    render(<Harness initial={sketchItem([], '')} changes={changes} />);
    fireEvent.change(screen.getByRole('textbox', { name: 'Sketch title' }), {
      target: { value: 'Store layout' },
    });
    await act(async () => {});
    expect(changes.at(-1)).toEqual({ title: 'Store layout' });
  });
});

describe('sketches on the desk', () => {
  it('can be added from the desk toolbar', async () => {
    const { default: App } = await import('./App');
    const user = userEvent.setup();
    render(<App />);
    const desk = await screen.findByRole('region', {
      name: 'Desk for Solar backpack',
    });
    await user.click(screen.getByRole('button', { name: 'Add sketch' }));
    // The demo already has a sketch; this is the new, untitled one.
    const card = await within(desk).findByRole('article', { name: /^Sketch(?!: How the power flows)/ });
    expect(within(card).getByRole('application', { name: 'Drawing canvas: empty' })).toBeInTheDocument();
  });
});
