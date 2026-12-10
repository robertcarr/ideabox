import { emptyRecord, recordActivity, type ActivityRecord } from './activity';
import type { SketchShape } from '../plugins/sketch/types';
import type { DeskItem, Idea } from './types';

/** Sample content shown the first time the prototype runs. */
/** A small diagram for the Sketch item; the same drawing as the server's demo (onboarding.py). */
const DEMO_SKETCH_SHAPES: SketchShape[] = [
  { id: 'sun', type: 'oval', color: 'gold', x: 40, y: 24, w: 110, h: 56, text: 'Sun' },
  { id: 'a0', type: 'arrow', color: 'gold', x1: 95, y1: 84, x2: 95, y2: 136 },
  { id: 'panel', type: 'box', color: 'blue', x: 30, y: 140, w: 130, h: 64, text: 'Solar panel' },
  { id: 'a1', type: 'arrow', color: 'ink', x1: 166, y1: 172, x2: 226, y2: 172 },
  { id: 'battery', type: 'box', color: 'green', x: 232, y: 140, w: 130, h: 64, text: 'Battery pack' },
  { id: 'a2', type: 'arrow', color: 'ink', x1: 368, y1: 172, x2: 428, y2: 172 },
  { id: 'phone', type: 'box', color: 'purple', x: 434, y: 140, w: 130, h: 64, text: 'Phone' },
  { id: 'note', type: 'text', color: 'red', x: 30, y: 250, text: 'Panel clips off; the battery stays in the bag' },
  { id: 'tick', type: 'pen', color: 'red', points: [30, 290, 60, 296, 100, 288, 140, 297, 180, 289, 220, 295] },
];

export function seedData(now = new Date()): { ideas: Idea[]; items: DeskItem[] } {
  const day = (offset: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    return d.toISOString().slice(0, 10);
  };
  const at = (offset: number, hour: number) => {
    const d = new Date(now);
    d.setDate(d.getDate() + offset);
    d.setHours(hour, 0, 0, 0);
    return d.toISOString();
  };
  const created = now.toISOString();

  const ideas: Idea[] = [
    {
      id: 'idea-solar',
      title: 'Solar backpack',
      tags: ['hardware', 'prototype'],
      color: 'teal',
      createdAt: created,
      description: 'A day pack with a clip-off solar panel that charges your phone on the trail.',
      priority: 'high',
    },
    {
      id: 'idea-tools',
      title: 'Tool library',
      tags: ['community'],
      color: 'amber',
      createdAt: created,
      description: 'Borrow a drill instead of buying one: a shared tool shed for the neighbourhood.',
      priority: 'medium',
    },
    { id: 'idea-podcast', title: 'Podcast pitch', tags: ['media'], color: 'blue', createdAt: created },
  ];

  const base = { createdBy: 'user' as const, rotation: 0 };
  const items: DeskItem[] = [
    {
      ...base,
      id: 'item-pitch',
      ideaId: 'idea-solar',
      kind: 'note',
      x: 100,
      y: 24,
      z: 1,
      title: 'The pitch',
      html:
        '<p>A day pack with a removable solar panel that charges a phone on the trail. The panel clips off so the bag still works as a commuter bag during the week.</p>' +
        '<ul><li><p>Does the panel survive being folded into the lid pocket?</p></li><li><p>Battery in the bag, or charge the phone directly?</p></li><li><p>Who already sells this, and at what price?</p></li></ul>',
    },
    {
      ...base,
      id: 'item-raincover',
      ideaId: 'idea-solar',
      kind: 'sticky',
      x: 520,
      y: 40,
      z: 2,
      rotation: 2,
      color: 'yellow',
      text: 'What if the panel doubles as a rain cover?',
    },
    {
      ...base,
      id: 'item-sells',
      ideaId: 'idea-solar',
      kind: 'sticky',
      x: 560,
      y: 300,
      z: 3,
      rotation: -3,
      color: 'pink',
      text: 'Check who already sells this!',
    },
    {
      ...base,
      id: 'item-names',
      ideaId: 'idea-solar',
      kind: 'sticky',
      x: 780,
      y: 260,
      z: 4,
      rotation: 1,
      color: 'blue',
      text: 'Name ideas: Sunpack, Daylight',
      containerId: 'item-inspiration',
    },
    {
      ...base,
      id: 'item-inspiration',
      ideaId: 'idea-solar',
      kind: 'collection',
      x: 560,
      y: 520,
      z: 11,
      title: 'Inspiration',
      open: false,
    },
    {
      ...base,
      id: 'item-todos',
      accent: 'red',
      ideaId: 'idea-solar',
      kind: 'todos',
      x: 820,
      y: 40,
      z: 5,
      title: 'To-dos',
      todos: [
        { id: 't1', text: 'Order 20 W flexible panel', done: false, due: day(1) },
        { id: 't2', text: 'Sketch strap wiring route', done: false, due: day(3) },
        { id: 't3', text: 'Ask Dana about fabric samples', done: true, due: day(6) },
      ],
    },
    {
      ...base,
      id: 'item-goal',
      accent: 'green',
      ideaId: 'idea-solar',
      kind: 'goal',
      x: 100,
      y: 560,
      z: 6,
      title: 'Working prototype',
      // Same steps as the server's demo (onboarding.py).
      steps: [
        { id: 'g1', text: 'Sketch the panel mount', done: true },
        { id: 'g2', text: 'Sew a test lid pocket', done: true },
        { id: 'g3', text: 'Wire the battery and USB port', done: false },
        { id: 'g4', text: 'Field test on a day hike', done: false },
        { id: 'g5', text: 'Fix what broke', done: false },
      ],
      done: 2,
      total: 5,
    },
    {
      ...base,
      id: 'item-call',
      accent: 'red',
      ideaId: 'idea-solar',
      kind: 'reminder',
      x: 1180,
      y: 40,
      z: 7,
      text: 'Call with battery supplier',
      at: at(2, 14),
    },
    {
      ...base,
      id: 'item-budget',
      ideaId: 'idea-solar',
      kind: 'sheet',
      x: 1180,
      y: 220,
      z: 8,
      title: 'Parts budget',
      cells: [
        ['Part', 'Qty', 'Unit cost', 'Total'],
        ['20 W flexible panel', '1', '64', '=B2*C2'],
        ['10 Ah battery pack', '1', '28', '=B3*C3'],
        ['Ripstop fabric (m)', '2', '12', '=B4*C4'],
        ['Total', '', '', '=SUM(D2:D4)'],
      ],
    },
    {
      ...base,
      id: 'item-research',
      accent: 'blue',
      ideaId: 'idea-solar',
      kind: 'folder',
      x: 100,
      y: 960,
      z: 9,
      title: 'Research',
      entries: [
        { id: 'f-competitors', parentId: null, type: 'folder', name: 'Competitors', createdAt: created },
        { id: 'f-suppliers', parentId: null, type: 'folder', name: 'Supplier quotes', createdAt: created },
        { id: 'f-panels', parentId: 'f-suppliers', type: 'folder', name: 'Panels', createdAt: created },
      ],
    },
    {
      ...base,
      id: 'item-link',
      accent: 'blue',
      ideaId: 'idea-solar',
      kind: 'link',
      x: 1180,
      y: 520,
      z: 10,
      url: 'https://en.wikipedia.org/wiki/Solar_panel',
      title: 'How solar panels work',
    },
    {
      ...base,
      id: 'item-sketch',
      accent: 'gold',
      ideaId: 'idea-solar',
      kind: 'sketch',
      x: 520,
      y: 740,
      z: 12,
      title: 'How the power flows',
      shapes: DEMO_SKETCH_SHAPES,
    },
    {
      ...base,
      id: 'item-board',
      ideaId: 'idea-tools',
      kind: 'todos',
      x: 100,
      y: 40,
      z: 1,
      title: 'Getting started',
      todos: [
        { id: 't4', text: 'Email the library board', done: false, due: day(2) },
        { id: 't5', text: 'List the first 20 tools', done: false },
      ],
    },
    {
      ...base,
      id: 'item-trailer',
      ideaId: 'idea-podcast',
      kind: 'reminder',
      x: 100,
      y: 40,
      z: 1,
      text: 'Record trailer draft',
      at: at(5, 10),
    },
  ];

  return { ideas, items };
}

/**
 * Demo history for the sample ideas, so Home shows each activity level on day one:
 * Solar backpack is busy, Tool library has gone quiet, Podcast pitch is dormant.
 */
export function seedActivity(now = new Date()): Record<string, ActivityRecord> {
  const history = (pattern: number[]) => {
    // pattern[0] is today, pattern[1] yesterday, and so on.
    let rec = emptyRecord();
    pattern.forEach((count, ago) => {
      if (!count) return;
      const d = new Date(now);
      d.setDate(d.getDate() - ago);
      d.setHours(15, 0, 0, 0);
      rec = recordActivity(rec, d, count);
    });
    return rec;
  };
  return {
    'idea-solar': history([4, 6, 2, 0, 5, 3, 1, 2, 0, 1, 3, 0, 2, 1]),
    'idea-tools': history([0, 0, 0, 1, 0, 0, 0, 2, 1, 0, 3, 2, 0, 1]),
    'idea-podcast': history([0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1]),
  };
}
