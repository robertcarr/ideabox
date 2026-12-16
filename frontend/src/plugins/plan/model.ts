/**
 * Plain helpers for Project plans: dates, progress, what to show on the card, and the conversion
 * to and from SVAR React Gantt's tasks and links (which use Date objects and an exclusive end).
 * The server checks the same rules (backend/src/ideaboard_core/plugins/plan.py).
 */
import type { PlanItem, PlanLink, PlanTask } from './types';

export const PLAN_LIMITS = { tasks: 150, links: 300, text: 120 } as const;

const DAY = 86_400_000;

/** "2027-01-04" as a local date at midnight. */
export function parseDay(day: string): Date {
  const [y, m, d] = day.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

/** A local date as "2027-01-04". */
export function formatDay(date: Date): string {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${p(date.getMonth() + 1)}-${p(date.getDate())}`;
}

export function addDays(day: string, n: number): string {
  const d = parseDay(day);
  d.setDate(d.getDate() + n);
  return formatDay(d);
}

export function newTaskId(): string {
  return `t-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

/** A new plan's first task, so the chart has something to show: a week from today. */
export function firstTask(today = new Date()): PlanTask {
  const start = formatDay(today);
  return { id: newTaskId(), text: 'First task', start, end: addDays(start, 6), progress: 0, type: 'task', parent: null };
}

/** The plan's first and last day, or null while it has no tasks. */
export function planSpan(tasks: PlanTask[]): { start: string; end: string } | null {
  if (!tasks.length) return null;
  return { start: tasks.map((t) => t.start).sort()[0], end: tasks.map((t) => t.end).sort().at(-1)! };
}

/** Overall progress: each task counts by its length in days (a milestone counts as one day). */
export function planProgress(tasks: PlanTask[]): number {
  const work = tasks.filter((t) => t.type !== 'summary');
  if (!work.length) return 0;
  const weight = (t: PlanTask) => Math.max(1, Math.round((parseDay(t.end).getTime() - parseDay(t.start).getTime()) / DAY) + 1);
  const total = work.reduce((n, t) => n + weight(t), 0);
  return Math.round(work.reduce((n, t) => n + weight(t) * t.progress, 0) / total);
}

/** What the card lists: unfinished tasks, soonest first (overdue ones flagged). */
export function upcoming(tasks: PlanTask[], today = formatDay(new Date()), limit = 4): (PlanTask & { overdue: boolean })[] {
  return tasks
    .filter((t) => t.progress < 100 && t.type !== 'summary')
    .sort((a, b) => a.start.localeCompare(b.start) || a.end.localeCompare(b.end))
    .slice(0, limit)
    .map((t) => ({ ...t, overdue: t.end < today }));
}

/** The plan in words, for the AI and search. */
export function planText(item: PlanItem): string {
  const span = planSpan(item.tasks);
  const head = span
    ? `A project plan of ${item.tasks.length} task${item.tasks.length === 1 ? '' : 's'}, ${span.start} to ${span.end}, ${planProgress(item.tasks)}% done.`
    : 'An empty project plan.';
  const lines = item.tasks.map((t) => `- ${t.text || 'Untitled task'} (${t.type === 'milestone' ? t.start : `${t.start} to ${t.end}`}, ${t.progress}%)`);
  return [item.title, head, ...lines].filter(Boolean).join('\n');
}

// ---- SVAR React Gantt ----------------------------------------------------------------------

/** The fields of SVAR's task this app uses. */
export interface GanttTask {
  id: string;
  text: string;
  start: Date;
  end: Date;
  progress: number;
  type: string;
  parent?: string | number;
  open?: boolean;
}

export interface GanttLink {
  id: string;
  source: string;
  target: string;
  type: string;
}

/** Our tasks as SVAR's: its end is exclusive (the day after the last day). */
export function toGantt(item: Pick<PlanItem, 'tasks' | 'links'>): { tasks: GanttTask[]; links: GanttLink[] } {
  const ids = new Set(item.tasks.map((t) => t.id));
  return {
    tasks: item.tasks.map((t) => ({
      id: t.id,
      text: t.text,
      start: parseDay(t.start),
      end: parseDay(t.type === 'milestone' ? t.start : addDays(t.end, 1)),
      progress: t.progress,
      type: t.type,
      ...(t.parent && ids.has(t.parent) ? { parent: t.parent } : {}),
      open: true,
    })),
    links: item.links.filter((l) => ids.has(l.source) && ids.has(l.target)).map((l) => ({ ...l })),
  };
}

const KNOWN_TYPES: PlanTask['type'][] = ['task', 'milestone', 'summary'];
const LINK_TYPES: PlanLink['type'][] = ['e2s', 's2s', 'e2e', 's2e'];

/**
 * SVAR's tasks and links back as ours, cleaned so the server accepts them: ids as text, days in
 * order, progress whole and in range, parents and links only between tasks of the plan, within limits.
 */
export function fromGantt(tasks: Partial<GanttTask>[], links: Partial<GanttLink>[]): { tasks: PlanTask[]; links: PlanLink[] } {
  const out: PlanTask[] = [];
  for (const t of tasks.slice(0, PLAN_LIMITS.tasks)) {
    if (t.id === undefined || !(t.start instanceof Date) || Number.isNaN(t.start.getTime())) continue;
    const type = KNOWN_TYPES.includes(t.type as PlanTask['type']) ? (t.type as PlanTask['type']) : 'task';
    const start = formatDay(t.start);
    const endExclusive = t.end instanceof Date && !Number.isNaN(t.end.getTime()) ? t.end : t.start;
    let end = type === 'milestone' ? start : addDays(formatDay(endExclusive), -1);
    if (end < start) end = start;
    out.push({
      id: String(t.id),
      text: (t.text ?? '').slice(0, PLAN_LIMITS.text),
      start,
      end,
      progress: Math.min(100, Math.max(0, Math.round(Number(t.progress) || 0))),
      type,
      parent: t.parent !== undefined && t.parent !== null && t.parent !== 0 && String(t.parent) !== '0' ? String(t.parent) : null,
    });
  }
  const ids = new Set(out.map((t) => t.id));
  for (const t of out) if (t.parent && (!ids.has(t.parent) || t.parent === t.id)) t.parent = null;
  const seen = new Set<string>();
  const cleanLinks: PlanLink[] = [];
  for (const l of links) {
    const source = String(l.source);
    const target = String(l.target);
    const id = String(l.id ?? `${source}-${target}`);
    if (!ids.has(source) || !ids.has(target) || source === target || seen.has(id)) continue;
    seen.add(id);
    cleanLinks.push({ id, source, target, type: LINK_TYPES.includes(l.type as PlanLink['type']) ? (l.type as PlanLink['type']) : 'e2s' });
    if (cleanLinks.length >= PLAN_LIMITS.links) break;
  }
  return { tasks: out, links: cleanLinks };
}
