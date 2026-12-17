import type { Point } from './charts';

/** Points for a daily series: a tick on the first day, then every week, and on the last day. */
export function dailyPoints<T extends { date: string }>(rows: T[], value: (r: T) => number | null): Point[] {
  return rows.map((r, i) => {
    const d = new Date(`${r.date}T00:00:00Z`);
    const short = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
    const tick = i === rows.length - 1 || (i % 7 === 0 && rows.length - 1 - i >= 4) ? short : '';
    return { label: d.toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' }), tick, value: value(r) };
  });
}

/** Points for an hourly (or coarser) series from the backend tab. */
export function timePoints(times: string[], values: (number | null)[], periodSeconds: number): Point[] {
  const every = Math.max(1, Math.ceil(times.length / 6));
  return times.map((t, i) => {
    const d = new Date(t);
    const label =
      periodSeconds >= 86400
        ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
        : d.toLocaleString('en-US', { month: 'short', day: 'numeric', hour: 'numeric' });
    const tick = i % every === 0 ? (periodSeconds >= 86400 || times.length > 48 ? d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : d.toLocaleTimeString('en-US', { hour: 'numeric' })) : '';
    return { label, tick, value: values[i] ?? null };
  });
}
