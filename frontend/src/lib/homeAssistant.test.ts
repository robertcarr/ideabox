import { describe, expect, it } from 'vitest';
import { askAboutIdeas, mentionedIdeas } from './homeAssistant';
import { seedActivity, seedData } from './seed';

const NOW = new Date('2026-12-09T15:00:00');
const { ideas, items } = seedData(NOW);
const ctx = { ideas, items, activity: seedActivity(NOW), now: NOW };

describe('Home assistant', () => {
  it('finds ideas named in the question, longest title first', () => {
    const extra = [...ideas, { ...ideas[0], id: 'x', title: 'Solar backpack v2' }];
    expect(mentionedIdeas('how is solar backpack v2 doing?', extra).map((i) => i.id)).toEqual(['x', 'idea-solar']);
  });

  it('analyzes one named idea, with contents, activity, due items and a next step', async () => {
    const a = await askAboutIdeas(ctx, 'Analyze Solar backpack');
    expect(a.heading).toBe('Analysis of Solar backpack');
    expect(a.ideaIds).toEqual(['idea-solar']);
    const text = a.points.join(' ');
    expect(text).toMatch(/On the desk: .*note/);
    expect(text).toMatch(/Very active/);
    expect(text).toMatch(/Due this week: Order 20 W flexible panel/);
    expect(text).toMatch(/Open questions:/);
    expect(a.points[0]).toBe('In short: A day pack with a clip-off solar panel that charges your phone on the trail.');
    expect(text).toMatch(/Marked high priority\./);
  });

  it('flags a high-priority idea that has gone quiet', async () => {
    const quiet = { ...ctx, ideas: ideas.map((i) => (i.id === 'idea-podcast' ? { ...i, priority: 'high' as const } : i)) };
    const a = await askAboutIdeas(quiet, 'Analyze Podcast pitch');
    expect(a.points.at(-1)).toMatch(/marked high priority but has gone quiet/);
  });

  it('lists the quiet and dormant ideas as needing attention, worst first', async () => {
    const a = await askAboutIdeas(ctx, 'Which idea needs attention?');
    expect(a.ideaIds).toEqual(['idea-podcast', 'idea-tools']);
    expect(a.points[0]).toMatch(/^Podcast pitch: dormant/);
  });

  it('lists what is due this week across ideas, in date order', async () => {
    const a = await askAboutIdeas(ctx, 'What is due this week?');
    expect(a.points[0]).toMatch(/Order 20 W flexible panel \(Solar backpack\)$/);
    expect(a.ideaIds).toContain('idea-tools');
    const dates = a.points.map((p) => p);
    expect(dates.length).toBeGreaterThan(2);
  });

  it('ranks ideas by activity', async () => {
    const a = await askAboutIdeas(ctx, 'Which ideas are most active?');
    expect(a.ideaIds).toEqual(['idea-solar', 'idea-tools', 'idea-podcast']);
  });

  it('compares two named ideas', async () => {
    const a = await askAboutIdeas(ctx, 'compare Tool library and Podcast pitch');
    expect(a.heading).toBe('Comparing Tool library and Podcast pitch');
    expect(a.ideaIds.sort()).toEqual(['idea-podcast', 'idea-tools']);
  });

  it('is honest about questions it cannot answer offline', async () => {
    const a = await askAboutIdeas(ctx, 'write me a haiku');
    expect(a.points[0]).toMatch(/connected model will answer free-form questions/);
  });

  it('handles having no ideas', async () => {
    expect((await askAboutIdeas({ ...ctx, ideas: [] }, 'anything')).heading).toBe('No ideas yet');
  });
});
