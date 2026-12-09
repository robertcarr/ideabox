import { describe, expect, it } from 'vitest';
import { askAssistant, datedEntries, findQuestions, htmlToText, suggestTags, tidyLayout } from './assistant';
import { seedData } from './seed';
import type { DeskItem, Idea } from './types';

const { ideas, items: allItems } = seedData(new Date('2026-12-09T10:00:00Z'));
const idea: Idea = ideas[0];
const items = allItems.filter((i) => i.ideaId === idea.id);

describe('assistant helpers', () => {
  it('extracts plain text from note HTML, one line per block', () => {
    expect(htmlToText('<p>One</p><ul><li><p>Two?</p></li></ul>')).toBe('One\nTwo?');
  });

  it('finds open questions in notes and stickies, without duplicates', () => {
    const qs = findQuestions(items);
    expect(qs).toContain('Battery in the bag, or charge the phone directly?');
    expect(qs).toContain('What if the panel doubles as a rain cover?');
    expect(new Set(qs).size).toBe(qs.length);
  });

  it('ignores pending suggestions when looking for questions', () => {
    const pending: DeskItem = { ...items[1], id: 'p', pending: true, kind: 'sticky', text: 'Pending?', color: 'pink' } as DeskItem;
    expect(findQuestions([pending])).toEqual([]);
  });

  it('suggests tags that are not already on the idea', () => {
    const tags = suggestTags({ idea, items });
    expect(tags).toContain('energy');
    expect(tags).not.toContain('hardware');
    expect(tags.length).toBeLessThanOrEqual(4);
  });

  it('lists dated items in date order and skips finished to-dos', () => {
    const entries = datedEntries(items);
    const dates = entries.map((e) => e.date);
    expect(dates).toEqual([...dates].sort());
    expect(entries.map((e) => e.text)).not.toContain('Ask Dana about fabric samples');
  });

  it('tidies into one column per kind with no overlaps inside a column', () => {
    const moves = tidyLayout(items);
    // Everything on the desk moves; items tucked into a desk folder stay put.
    expect(moves).toHaveLength(items.filter((i) => !i.containerId).length);
    expect(moves.map((m) => m.id)).not.toContain('item-names');
    const stickies = moves.filter((m) => items.find((i) => i.id === m.id)?.kind === 'sticky');
    expect(new Set(stickies.map((m) => m.x)).size).toBe(1);
    const ys = stickies.map((m) => m.y);
    expect(ys).toEqual([...ys].sort((a, b) => a - b));
    expect(new Set(ys).size).toBe(ys.length);
  });
});

describe('askAssistant', () => {
  it('never edits directly: tidy returns moves to confirm, not new items', async () => {
    const r = await askAssistant({ idea, items }, 'Tidy the desk');
    expect(r.moves.length).toBeGreaterThan(0);
    expect(r.newItems).toEqual([]);
  });

  it('turns questions into one pending to-do list', async () => {
    const r = await askAssistant({ idea, items }, 'Turn open questions into to-dos');
    expect(r.newItems).toHaveLength(1);
    expect(r.newItems[0]).toMatchObject({ kind: 'todos', title: 'Answer open questions' });
  });

  it('proposes tags for confirmation', async () => {
    const r = await askAssistant({ idea, items }, 'Suggest tags');
    expect(r.tags.length).toBeGreaterThan(0);
  });

  it('drafts a timeline note with escaped text', async () => {
    const withHtml = [...items, { ...items[7 - 1], id: 'r2', kind: 'reminder', text: '<b>launch</b>', at: '2026-12-20T10:00:00Z' } as DeskItem];
    const r = await askAssistant({ idea, items: withHtml }, 'Draft a timeline');
    const note = r.newItems[0];
    expect(note.kind).toBe('note');
    if (note.kind === 'note') {
      expect(note.html).toContain('&lt;b&gt;launch&lt;/b&gt;');
      expect(note.html).not.toContain('<b>launch');
    }
  });

  it('says so when there is nothing to schedule', async () => {
    const r = await askAssistant({ idea, items: [] }, 'Draft a timeline');
    expect(r.newItems).toEqual([]);
    expect(r.message).toMatch(/Nothing on this desk has a date/);
  });

  it('answers anything else with a summary sticky', async () => {
    const r = await askAssistant({ idea, items }, 'How is this going?');
    expect(r.newItems[0]).toMatchObject({ kind: 'sticky', color: 'green' });
  });
});
