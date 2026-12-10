/**
 * Drawing logic for sketches, kept free of React so it is easy to test: geometry,
 * stroke simplification, hit boxes, the words the AI reads, and the SVG used as the
 * rolled-up thumbnail.
 */
import { colors, itemAccents } from '../../theme/tokens';
import type { BoxShape, LineShape, SketchColor, SketchShape, TextShape } from './types';

/** This plugin's design tokens. Shapes are stored in canvas units, so they look the same at any width. */
export const sketchTokens = {
  width: 640,
  view: { w: 600, h: 380 },
  stroke: 2.5,
  fontSize: 18,
  labelSize: 16,
  /** Background dots, for lining things up. */
  dot: '#D5DBD7',
  selection: colors.accent,
} as const;

/** Server limits (backend/src/ideaboard_core/plugins/sketch.py), so a drawing always saves. */
export const LIMITS = {
  shapes: 400,
  points: 2000,
  text: 200,
  label: 80,
  title: 200,
  bytes: 300_000,
} as const;

/** Whether shapes still fit in one item (the server refuses items over 350 KB). */
export const fitsInItem = (shapes: SketchShape[]) => JSON.stringify(shapes).length <= LIMITS.bytes;

export const SKETCH_COLORS: Record<SketchColor, { name: string; hex: string }> = {
  ink: { name: 'Black', hex: colors.ink },
  red: { name: 'Red', hex: itemAccents.red.line },
  gold: { name: 'Gold', hex: itemAccents.gold.line },
  green: { name: 'Green', hex: itemAccents.green.line },
  blue: { name: 'Blue', hex: itemAccents.blue.line },
  purple: { name: 'Purple', hex: itemAccents.purple.line },
};
export const COLOR_ORDER = Object.keys(SKETCH_COLORS) as SketchColor[];

export const newShapeId = () => `s${Math.random().toString(36).slice(2, 10)}`;

const round = (n: number) => Math.round(n * 10) / 10;
export const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

/** Drops points that add nothing (closer than `minGap` to the last kept one) and rounds the rest. */
export function simplify(points: number[], minGap = 2): number[] {
  if (points.length <= 2) return points.map(round);
  const out = [round(points[0]), round(points[1])];
  for (let i = 2; i < points.length; i += 2) {
    const last = i === points.length - 2;
    const dx = points[i] - out[out.length - 2];
    const dy = points[i + 1] - out[out.length - 1];
    if (last || dx * dx + dy * dy >= minGap * minGap) out.push(round(points[i]), round(points[i + 1]));
  }
  return out.slice(0, LIMITS.points);
}

/** A smooth path through a stroke's points (quadratic curves through the midpoints). */
export function penPath(points: number[]): string {
  if (points.length < 2) return '';
  const [x0, y0] = points;
  if (points.length === 2) return `M${x0} ${y0}l0.01 0`; // a dot
  let d = `M${x0} ${y0}`;
  for (let i = 2; i < points.length - 2; i += 2) {
    const mx = round((points[i] + points[i + 2]) / 2);
    const my = round((points[i + 1] + points[i + 3]) / 2);
    d += `Q${points[i]} ${points[i + 1]} ${mx} ${my}`;
  }
  return `${d}L${points[points.length - 2]} ${points[points.length - 1]}`;
}

/** The two short strokes that make an arrow's head, as a path. */
export function arrowHead(s: Pick<LineShape, 'x1' | 'y1' | 'x2' | 'y2'>, size = 14): string {
  const angle = Math.atan2(s.y2 - s.y1, s.x2 - s.x1);
  const spread = Math.PI / 7;
  const a = {
    x: round(s.x2 - size * Math.cos(angle - spread)),
    y: round(s.y2 - size * Math.sin(angle - spread)),
  };
  const b = {
    x: round(s.x2 - size * Math.cos(angle + spread)),
    y: round(s.y2 - size * Math.sin(angle + spread)),
  };
  return `M${a.x} ${a.y}L${s.x2} ${s.y2}L${b.x} ${b.y}`;
}

/** A box from two corners, in any order. */
export function boxFrom(x1: number, y1: number, x2: number, y2: number) {
  return {
    x: round(Math.min(x1, x2)),
    y: round(Math.min(y1, y2)),
    w: round(Math.abs(x2 - x1)),
    h: round(Math.abs(y2 - y1)),
  };
}

/** Rough width of a line of text, for selection outlines and thumbnails. */
const textWidth = (text: string, size: number) => Math.max(size, text.length * size * 0.55);

export function bounds(s: SketchShape): {
  x: number;
  y: number;
  w: number;
  h: number;
} {
  switch (s.type) {
    case 'pen': {
      const xs = s.points.filter((_, i) => i % 2 === 0);
      const ys = s.points.filter((_, i) => i % 2 === 1);
      const x = Math.min(...xs);
      const y = Math.min(...ys);
      return { x, y, w: Math.max(...xs) - x, h: Math.max(...ys) - y };
    }
    case 'box':
    case 'oval':
      return { x: s.x, y: s.y, w: s.w, h: s.h };
    case 'line':
    case 'arrow':
      return boxFrom(s.x1, s.y1, s.x2, s.y2);
    case 'text':
      return {
        x: s.x,
        y: s.y,
        w: textWidth(s.text, sketchTokens.fontSize),
        h: sketchTokens.fontSize * 1.3,
      };
  }
}

/** The shape moved by (dx, dy). */
export function moved<S extends SketchShape>(s: S, dx: number, dy: number): S {
  const r = (n: number) => round(n);
  switch (s.type) {
    case 'pen':
      return {
        ...s,
        points: s.points.map((p, i) => r(p + (i % 2 === 0 ? dx : dy))),
      };
    case 'line':
    case 'arrow':
      return {
        ...s,
        x1: r(s.x1 + dx),
        y1: r(s.y1 + dy),
        x2: r(s.x2 + dx),
        y2: r(s.y2 + dy),
      };
    default:
      return {
        ...s,
        x: r((s as BoxShape | TextShape).x + dx),
        y: r((s as BoxShape | TextShape).y + dy),
      };
  }
}

/** Whether a shape has words a person can edit (a text, or a box's label). */
export const hasText = (s: SketchShape): s is BoxShape | TextShape => s.type === 'text' || s.type === 'box' || s.type === 'oval';

const NOUNS: Record<SketchShape['type'], [string, string]> = {
  pen: ['drawing', 'drawings'],
  box: ['box', 'boxes'],
  oval: ['oval', 'ovals'],
  line: ['line', 'lines'],
  arrow: ['arrow', 'arrows'],
  text: ['text', 'texts'],
};

/** "3 boxes, 2 arrows, 1 drawing", in a fixed order; text is left out (its words are listed instead). */
export function describeShapes(shapes: SketchShape[]): string {
  const counts = new Map<SketchShape['type'], number>();
  for (const s of shapes) if (s.type !== 'text') counts.set(s.type, (counts.get(s.type) ?? 0) + 1);
  return (['box', 'oval', 'arrow', 'line', 'pen'] as const)
    .filter((t) => counts.get(t))
    .map((t) => `${counts.get(t)} ${NOUNS[t][counts.get(t) === 1 ? 0 : 1]}`)
    .join(', ');
}

/** The words written on the sketch: box labels and text, top to bottom. */
export function sketchWords(shapes: SketchShape[]): string[] {
  return shapes
    .filter(hasText)
    .filter((s) => s.text?.trim())
    .sort((a, b) => a.y - b.y || a.x - b.x)
    .map((s) => s.text!.trim());
}

/** A short spoken name for one shape, for screen readers. */
export function shapeName(s: SketchShape): string {
  const color = SKETCH_COLORS[s.color]?.name.toLowerCase() ?? '';
  const noun = NOUNS[s.type][0];
  const words = hasText(s) && s.text?.trim() ? ` "${s.text.trim()}"` : '';
  return `${color} ${s.type === 'text' ? 'text' : noun}${words}`.trim();
}

const xml = (t: string) => t.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** The drawing as a standalone SVG data URL, for the rolled-up thumbnail and its hover preview. */
export function sketchThumbnail(shapes: SketchShape[]): string | undefined {
  if (!shapes.length) return undefined;
  const { w, h } = sketchTokens.view;
  const stroke = (c: SketchColor) =>
    `stroke="${SKETCH_COLORS[c]?.hex ?? colors.ink}" stroke-width="${sketchTokens.stroke}" fill="none" stroke-linecap="round" stroke-linejoin="round"`;
  const fill = (c: SketchColor) => `fill="${SKETCH_COLORS[c]?.hex ?? colors.ink}"`;
  const font = 'font-family="Inter, system-ui, sans-serif"';
  const body = shapes
    .map((s) => {
      switch (s.type) {
        case 'pen':
          return `<path d="${penPath(s.points)}" ${stroke(s.color)}/>`;
        case 'line':
          return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" ${stroke(s.color)}/>`;
        case 'arrow':
          return `<line x1="${s.x1}" y1="${s.y1}" x2="${s.x2}" y2="${s.y2}" ${stroke(s.color)}/><path d="${arrowHead(s)}" ${stroke(s.color)}/>`;
        case 'box':
        case 'oval': {
          const shape =
            s.type === 'box'
              ? `<rect x="${s.x}" y="${s.y}" width="${s.w}" height="${s.h}" rx="6" ${stroke(s.color)}/>`
              : `<ellipse cx="${s.x + s.w / 2}" cy="${s.y + s.h / 2}" rx="${s.w / 2}" ry="${s.h / 2}" ${stroke(s.color)}/>`;
          const label = s.text?.trim()
            ? `<text x="${s.x + s.w / 2}" y="${s.y + s.h / 2}" text-anchor="middle" dominant-baseline="central" font-size="${sketchTokens.labelSize}" ${font} ${fill(s.color)}>${xml(s.text.trim())}</text>`
            : '';
          return shape + label;
        }
        case 'text':
          return `<text x="${s.x}" y="${s.y}" dominant-baseline="hanging" font-size="${sketchTokens.fontSize}" ${font} ${fill(s.color)}>${xml(s.text)}</text>`;
      }
    })
    .join('');
  // Framed on the drawing itself (square, so a small thumbnail shows it rather than empty canvas).
  const all = shapes.map(bounds);
  const left = Math.min(...all.map((b) => b.x));
  const top = Math.min(...all.map((b) => b.y));
  const right = Math.max(...all.map((b) => b.x + b.w));
  const bottom = Math.max(...all.map((b) => b.y + b.h));
  const side = Math.min(Math.max(w, h), Math.max(right - left, bottom - top, 80) + 32);
  const vx = round(clamp((left + right) / 2 - side / 2, -50, w));
  const vy = round(clamp((top + bottom) / 2 - side / 2, -50, h));
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${vx} ${vy} ${side} ${side}" width="${side}" height="${side}"><rect x="${vx}" y="${vy}" width="${side}" height="${side}" fill="#FFFFFF"/>${body}</svg>`;
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}
