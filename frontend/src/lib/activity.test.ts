import { describe, expect, it } from 'vitest';
import { dayKey, emptyRecord, lastActiveText, levelFor, recordActivity, RETAIN_DAYS, summarizeActivity, trendText } from './activity';
import { seedActivity } from './seed';

const NOW = new Date('2026-12-09T15:00:00');
const daysAgo = (n: number) => {
  const d = new Date(NOW);
  d.setDate(d.getDate() - n);
  return d;
};

describe('activity', () => {
  it('counts changes per local day and remembers the last one', () => {
    let rec = recordActivity(emptyRecord(), daysAgo(1));
    rec = recordActivity(rec, NOW);
    rec = recordActivity(rec, NOW, 2);
    expect(rec.days[dayKey(NOW)]).toBe(3);
    expect(rec.days[dayKey(daysAgo(1))]).toBe(1);
    expect(rec.lastAt).toBe(NOW.toISOString());
  });

  it('forgets days older than the retention window', () => {
    let rec = recordActivity(emptyRecord(), daysAgo(RETAIN_DAYS + 5));
    rec = recordActivity(rec, NOW);
    expect(Object.keys(rec.days)).toEqual([dayKey(NOW)]);
  });

  it('weights recent days more: the same changes score lower as they age', () => {
    const fresh = summarizeActivity('i', recordActivity(emptyRecord(), NOW, 10), NOW);
    const week = summarizeActivity('i', recordActivity(emptyRecord(), daysAgo(7), 10), NOW);
    expect(fresh.score).toBe(10);
    expect(week.score).toBe(5); // one half-life
  });

  it('gives 14 days oldest first, and splits this week from last week', () => {
    let rec = recordActivity(emptyRecord(), NOW, 3);
    rec = recordActivity(rec, daysAgo(9), 2);
    const s = summarizeActivity('i', rec, NOW);
    expect(s.daily).toHaveLength(14);
    expect(s.daily.at(-1)).toEqual({ date: dayKey(NOW), count: 3 });
    expect([s.thisWeek, s.lastWeek]).toEqual([3, 2]);
  });

  it('turns scores into levels', () => {
    expect([levelFor(0), levelFor(1), levelFor(6), levelFor(20)]).toEqual(['dormant', 'quiet', 'active', 'very-active']);
  });

  it('describes the trend and recency in words', () => {
    expect(trendText({ thisWeek: 7, lastWeek: 5 })).toBe('+40% vs last week');
    expect(trendText({ thisWeek: 2, lastWeek: 4 })).toBe('−50% vs last week');
    expect(trendText({ thisWeek: 3, lastWeek: 0 })).toBe('New this week');
    expect(trendText({ thisWeek: 0, lastWeek: 0 })).toBeNull();
    expect(lastActiveText(null, NOW)).toBe('No activity yet');
    expect(lastActiveText(daysAgo(1).toISOString(), NOW)).toMatch(/yesterday/);
  });

  it('seeds the demo ideas at three different levels', () => {
    const seed = seedActivity(NOW);
    const level = (id: string) => summarizeActivity(id, seed[id], NOW).level;
    expect(level('idea-solar')).toBe('very-active');
    expect(level('idea-tools')).toBe('quiet');
    expect(level('idea-podcast')).toBe('dormant');
  });
});
