/**
 * The Sketch plugin: a place to draw and make simple diagrams on the desk.
 *
 * Drawings are stored as shapes (strokes, boxes, ovals, lines, arrows and text), not as a
 * picture: they stay small, every part can be moved or removed later, and the AI can read
 * what is written on them. Backend half: backend/src/ideaboard_core/plugins/sketch.py.
 */
import DrawIcon from '@mui/icons-material/DrawOutlined';
import type { KindDefinition, Plugin } from '../types';
import { describeShapes, sketchThumbnail, sketchTokens, sketchWords } from './shapes';
import { SketchBody } from './SketchBody';
import './types';

const sketch: KindDefinition<'sketch'> = {
  kind: 'sketch',
  titleField: 'title',
  name: 'Sketch',
  handleLabel: 'Sketch',
  icon: DrawIcon,
  width: sketchTokens.width,
  summary: (i) => i.title,
  toText: (i) => {
    const words = sketchWords(i.shapes);
    return [
      i.title,
      `A sketch: ${describeShapes(i.shapes) || (words.length ? 'text only' : 'empty so far')}.`,
      ...(words.length ? [`Written on it: ${words.join('; ')}`] : []),
    ]
      .filter(Boolean)
      .join('\n');
  },
  essentials: (i) => [describeShapes(i.shapes) || (i.shapes.length ? 'Text only' : 'Empty sketch')],
  thumbnail: (i) => sketchThumbnail(i.shapes),
  // Title, tools, canvas (its height at this width) and the hint line.
  estimateHeight: () => 40 + 44 + Math.round(((sketchTokens.width - 34) * sketchTokens.view.h) / sketchTokens.view.w) + 70,
  layoutOrder: 55,
  Body: SketchBody,
  create: () => ({ kind: 'sketch', title: '', shapes: [] }),
  toolbar: { label: 'Add sketch', order: 65 },
};

export const sketchPlugin: Plugin = {
  id: 'ideaboard.sketch',
  name: 'Sketch',
  version: '1.0.0',
  description: 'Draw freely and make simple diagrams with boxes, arrows and labels.',
  kinds: [sketch],
};
