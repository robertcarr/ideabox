/**
 * How far an idea is from its target date: days left, how much of the time from its start has
 * passed, and a status that gets more urgent as the date gets close.
 *
 * The status looks at both: the share of time used (so a 2-year plan and a 2-week plan warn at the
 * same point) and the days left (so the last few days always warn, whatever the plan's length).
 */
import type { TargetStatus } from '../theme/tokens';

export const THRESHOLDS = {
  /** "Getting close" from 60% of the time used, or a week left. */
  gettingClose: { used: 0.6, days: 7 },
  /** "Due soon" from 85% of the time used, or 3 days left (and on the day itself). */
  dueSoon: { used: 0.85, days: 3 },
} as const;

export interface Timeline {
  /** Whole days from today to the target date: negative once it has passed. */
  daysLeft: number;
  /** Share of the time from start to target already used, 0 to 1. */
  used: number;
  status: TargetStatus;
}

/** A YYYY-MM-DD date (or the date part of an ISO timestamp) as a local day, at midnight. */
export function localDay(iso: string): Date {
  const [y, m, d] = iso.slice(0, 10).split('-').map(Number);
  return new Date(y, m - 1, d);
}

/** Today's local date as YYYY-MM-DD. */
export function isoDay(date: Date): string {
  return `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
}

const DAY = 24 * 60 * 60 * 1000;
const daysBetween = (a: Date, b: Date) => Math.round((b.getTime() - a.getTime()) / DAY);

export function timeline(createdAt: string, targetDate: string, now: Date = new Date()): Timeline {
  const today = localDay(isoDay(now));
  const start = localDay(createdAt);
  const target = localDay(targetDate);
  const daysLeft = daysBetween(today, target);
  const total = daysBetween(start, target);
  const used = total <= 0 ? 1 : Math.min(1, Math.max(0, daysBetween(start, today) / total));
  let status: TargetStatus = 'onTrack';
  if (daysLeft < 0) status = 'overdue';
  else if (daysLeft <= THRESHOLDS.dueSoon.days || used >= THRESHOLDS.dueSoon.used) status = 'dueSoon';
  else if (daysLeft <= THRESHOLDS.gettingClose.days || used >= THRESHOLDS.gettingClose.used) status = 'gettingClose';
  return { daysLeft, used, status };
}

/** "12 days left", "1 day left", "Due today", "3 days overdue". */
export function daysLeftText(daysLeft: number): string {
  if (daysLeft === 0) return 'Due today';
  const n = Math.abs(daysLeft);
  return daysLeft > 0 ? `${n} day${n === 1 ? '' : 's'} left` : `${n} day${n === 1 ? '' : 's'} overdue`;
}
