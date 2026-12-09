import { describe, expect, it } from 'vitest';
import { actionForPrompt, analysisToNote, analysisToTodos, analyzeItem, relatedItems } from './analyze';
import { seedData } from './seed';
import type { DeskItem, StickyItem } from './types';

const { ideas, items: all } = seedData(new Date('2026-12-09T10:00:00Z'));
const idea = ideas[0];
const items = all.filter((i) => i.ideaId === idea.id);
const ctx = { idea, items };

const sticky = (text: string, id = 'x'): StickyItem => ({
  id,
  ideaId: idea.id,
  kind: 'sticky',
  text,
  color: 'yellow',
  x: 0,
  y: 0,
  z: 1,
  rotation: 0,
  createdBy: 'user',
});

describe('actionForPrompt', () => {
  it('maps free-form instructions to the closest quick action', () => {
    expect(actionForPrompt('What could go wrong?')).toBe('risks');
    expect(actionForPrompt('give me next steps')).toBe('todos');
    expect(actionForPrompt('brainstorm more ideas')).toBe('expand');
    expect(actionForPrompt('how can I improve this')).toBe('feedback');
    expect(actionForPrompt('translate to French')).toBeNull();
  });
});

describe('analyzeItem', () => {
  it('gives concrete feedback on a short, vague sticky', async () => {
    const r = await analyzeItem(ctx, sticky('maybe something with straps'), { action: 'feedback' });
    expect(r.action).toBe('feedback');
    expect(r.heading).toBe('Feedback on Sticky note: maybe something with straps');
    expect(r.points.join(' ')).toMatch(/short/);
    expect(r.points.join(' ')).toMatch(/numbers/);
    expect(r.points.join(' ')).toMatch(/“maybe”/);
    expect(r.todos).toEqual([]);
  });

  it('points out related items on the same desk', async () => {
    const item = sticky('Battery in the bag would charge the phone directly', 'rel');
    expect(relatedItems(item, items).map((i) => i.id)).toContain('item-pitch');
  });

  it('finds topic risks and unanswered questions', async () => {
    const r = await analyzeItem(ctx, sticky('Lithium battery in the lid. Is it safe to fly with?'), { action: 'risks' });
    expect(r.points.join(' ')).toMatch(/safety certification/);
    expect(r.points).toContain('Unanswered: Is it safe to fly with?');
  });

  it('turns a sticky into to-dos the person can add', async () => {
    const r = await analyzeItem(ctx, sticky('What if the panel doubles as a rain cover?'), { action: 'todos' });
    expect(r.todos).toEqual(['Explore: the panel doubles as a rain cover']);
  });

  it('lets typed instructions override the quick action', async () => {
    const r = await analyzeItem(ctx, sticky('Solar panel on the lid'), { action: 'feedback', prompt: 'what are the risks?' });
    expect(r.action).toBe('risks');
    expect(r.prompt).toBe('what are the risks?');
  });

  it('says plainly when it cannot follow free-form instructions', async () => {
    const r = await analyzeItem(ctx, sticky('Solar panel on the lid'), { prompt: 'translate to French' });
    expect(r.action).toBe('feedback');
    expect(r.points[0]).toMatch(/cannot follow free-form instructions yet/);
  });

  it('notes that images are judged only by caption and description', async () => {
    const image = { ...sticky(''), kind: 'image', src: 'data:,', alt: 'Strap sketch', caption: 'v2', naturalWidth: 4, naturalHeight: 3 } as DeskItem;
    const r = await analyzeItem(ctx, image, { action: 'feedback' });
    expect(r.points[0]).toMatch(/caption and description/);
  });
});

describe('pinning an analysis', () => {
  it('makes an escaped note linked to its source item', async () => {
    const item = sticky('<b>bold</b> idea, maybe');
    const r = await analyzeItem(ctx, item, { prompt: 'review <this>' });
    const note = analysisToNote(item, r);
    expect(note).toMatchObject({ kind: 'note', createdBy: 'assistant', sourceId: 'x' });
    if (note.kind === 'note') {
      expect(note.html).toContain('review &lt;this&gt;');
      expect(note.html).not.toContain('<b>');
    }
  });

  it('makes a to-do list from suggested to-dos', async () => {
    const item = sticky('Call the factory. Is MOQ under 500?');
    const r = await analyzeItem(ctx, item, { action: 'todos' });
    const list = analysisToTodos(item, r);
    expect(list.kind).toBe('todos');
    if (list.kind === 'todos') expect(list.todos.map((t) => t.text)).toEqual(['Follow up: Call the factory', 'Find out: Is MOQ under 500']);
  });
});
