/**
 * How active each idea is, computed from a per-day count of changes.
 *
 * Every change made to an idea (items added, edited, moved, deleted; the idea renamed
 * or retagged) adds one to that day's count. The score weights recent days more,
 * halving every 7 days, so an idea cools off on its own when nobody touches it.
 */
import type { ID } from './types';

/** Changes per day (YYYY-MM-DD, local time), plus when the idea last changed. */
export interface ActivityRecord {
  days: Record<string, number>;
  lastAt: string | null;
}

export type ActivityLevel = 'very-active' | 'active' | 'quiet' | 'dormant';

export interface ActivitySummary {
  ideaId: ID;
  level: ActivityLevel;
  /** Recency-weighted change count. */
  score: number;
  /** Changes per day, oldest first, ending today. */
  daily: { date: string; count: number }[];
  thisWeek: number;
  lastWeek: number;
  lastAt: string | null;
}

export const HISTORY_DAYS = 14;
export const HALF_LIFE_DAYS = 7;
/** Days of history kept in storage. */
export const RETAIN_DAYS = 60;

export const LEVELS: Record<ActivityLevel, { label: string; min: number }> = {
  'very-active': { label: 'Very active', min: 20 },
  active: { label: 'Active', min: 6 },
  quiet: { label: 'Quiet', min: 1 },
  dormant: { label: 'Dormant', min: 0 },
};

export function dayKey(d: Date): string {
  const local = new Date(d.getTime() - d.getTimezoneOffset() * 60_000);
  return local.toISOString().slice(0, 10);
}

export function emptyRecord(): ActivityRecord {
  return { days: {}, lastAt: null };
}

/** Adds `count` changes at `at`, dropping days older than RETAIN_DAYS. */
export function recordActivity(rec: ActivityRecord, at: Date = new Date(), count = 1): ActivityRecord {
  const key = dayKey(at);
  const cutoff = new Date(at);
  cutoff.setDate(cutoff.getDate() - RETAIN_DAYS);
  const cut = dayKey(cutoff);
  const days: Record<string, number> = {};
  for (const [k, v] of Object.entries(rec.days)) if (k > cut) days[k] = v;
  days[key] = (days[key] ?? 0) + count;
  const lastAt = !rec.lastAt || at.toISOString() > rec.lastAt ? at.toISOString() : rec.lastAt;
  return { days, lastAt };
}

export function levelFor(score: number): ActivityLevel {
  if (score >= LEVELS['very-active'].min) return 'very-active';
  if (score >= LEVELS.active.min) return 'active';
  if (score >= LEVELS.quiet.min) return 'quiet';
  return 'dormant';
}

export function summarizeActivity(ideaId: ID, rec: ActivityRecord | undefined, now: Date = new Date()): ActivitySummary {
  const r = rec ?? emptyRecord();
  const daily: { date: string; count: number }[] = [];
  let score = 0;
  let thisWeek = 0;
  let lastWeek = 0;
  for (let ago = HISTORY_DAYS - 1; ago >= 0; ago--) {
    const d = new Date(now);
    d.setDate(d.getDate() - ago);
    const date = dayKey(d);
    const count = r.days[date] ?? 0;
    daily.push({ date, count });
    score += count * Math.pow(0.5, ago / HALF_LIFE_DAYS);
    if (ago < 7) thisWeek += count;
    else lastWeek += count;
  }
  score = Math.round(score * 10) / 10;
  return { ideaId, level: levelFor(score), score, daily, thisWeek, lastWeek, lastAt: r.lastAt };
}

/** "+40% vs last week", "Same as last week", "New this week", or null when both weeks are empty. */
export function trendText(s: Pick<ActivitySummary, 'thisWeek' | 'lastWeek'>): string | null {
  if (s.thisWeek === 0 && s.lastWeek === 0) return null;
  if (s.lastWeek === 0) return 'New this week';
  const pct = Math.round(((s.thisWeek - s.lastWeek) / s.lastWeek) * 100);
  if (pct === 0) return 'Same as last week';
  return `${pct > 0 ? '+' : '−'}${Math.abs(pct)}% vs last week`;
}

const rtf = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "today", "yesterday", "5 days ago", or "No activity yet". */
export function lastActiveText(lastAt: string | null, now: Date = new Date()): string {
  if (!lastAt) return 'No activity yet';
  const days = Math.round((new Date(dayKey(now)).getTime() - new Date(dayKey(new Date(lastAt))).getTime()) / 86_400_000);
  return `Last change ${rtf.format(-days, 'day')}`;
}
