/** The Sketch item, added to DeskItemKinds so the rest of the app knows about it. */
import type { DeskItemBase } from '../../lib/types';

/** Ink colors by name; the hex values live in tokens.ts, so stored drawings never carry raw CSS. */
export type SketchColor = 'ink' | 'red' | 'gold' | 'green' | 'blue' | 'purple';

interface ShapeBase {
  id: string;
  color: SketchColor;
}

/** A freehand stroke: points as a flat list, [x1, y1, x2, y2, …], in canvas units. */
export type PenShape = ShapeBase & { type: 'pen'; points: number[] };
/** A box or an oval, with an optional label in the middle. */
export type BoxShape = ShapeBase & {
  type: 'box' | 'oval';
  x: number;
  y: number;
  w: number;
  h: number;
  text?: string;
};
/** A straight line, or an arrow pointing at its end. */
export type LineShape = ShapeBase & {
  type: 'line' | 'arrow';
  x1: number;
  y1: number;
  x2: number;
  y2: number;
};
/** A line of text; (x, y) is its top left corner. */
export type TextShape = ShapeBase & {
  type: 'text';
  x: number;
  y: number;
  text: string;
};

export type SketchShape = PenShape | BoxShape | LineShape | TextShape;
export type ShapeType = SketchShape['type'];

export type SketchItem = DeskItemBase & {
  kind: 'sketch';
  title: string;
  shapes: SketchShape[];
};

declare module '../../lib/types' {
  interface DeskItemKinds {
    sketch: SketchItem;
  }
}
