/**
 * The Home assistant: questions about all of a person's ideas at once.
 *
 * Like the desk assistant, this is a local rule-based stand-in so the prototype works
 * offline. The real version sends the ideas (as fenced data) to an LLM and must return
 * the same `HomeAnswer` shape. It only reads; it never changes anything.
 */
import { LEVELS, summarizeActivity, trendText, type ActivityRecord, type ActivitySummary } from './activity';
import { simulateNetwork } from './api';
import { datedEntries, findQuestions } from './assistant';
import type { DeskItem, ID, Idea } from './types';

export interface HomeContext {
  ideas: Idea[];
  items: DeskItem[];
  activity: Record<ID, ActivityRecord>;
  now?: Date;
}

export interface HomeAnswer {
  heading: string;
  points: string[];
  /** Ideas the answer is about, in the order it mentions them, for "Open" links. */
  ideaIds: ID[];
  /** Set when the answer came from the AI model: shown as written (paragraphs and lists), and labelled. */
  blocks?: AnswerBlock[];
  /** Suggestions the AI added to desks, waiting for Keep or Discard. */
  suggested?: { ideaId: ID; itemId: ID; kind: string }[];
}

export type AnswerBlock = { type: 'paragraph'; text: string } | { type: 'list'; items: string[] };

/** Plain text from the model into paragraphs and "- " lists. */
export function textToBlocks(text: string): AnswerBlock[] {
  const blocks: AnswerBlock[] = [];
  for (const raw of text.split('\n')) {
    const line = raw.trim();
    if (!line) {
      blocks.push({ type: 'paragraph', text: '' });
      continue;
    }
    const item = /^[-*•]\s+(.*)$/.exec(line);
    const last = blocks[blocks.length - 1];
    if (item) {
      if (last?.type === 'list') last.items.push(item[1]);
      else blocks.push({ type: 'list', items: [item[1]] });
    } else if (last?.type === 'paragraph' && last.text) last.text += ` ${line}`;
    else blocks.push({ type: 'paragraph', text: line });
  }
  return blocks.filter((b) => (b.type === 'paragraph' ? b.text : b.items.length));
}

export const HOME_PROMPTS = [
  'Which idea needs attention?',
  'What is due this week?',
  'Which ideas are most active?',
  'Summarize all my ideas',
] as const;

interface IdeaFacts {
  idea: Idea;
  items: DeskItem[];
  activity: ActivitySummary;
  openTodos: number;
  overdue: { date: string; text: string }[];
  dueSoon: { date: string; text: string }[];
  questions: string[];
  pending: number;
}

const dayFmt = new Intl.DateTimeFormat(undefined, { weekday: 'short', month: 'short', day: 'numeric' });
const fmtDay = (iso: string) => dayFmt.format(new Date(`${iso}T12:00:00`));
const plural = (n: number, word: string) => `${n} ${word}${n === 1 ? '' : 's'}`;

function factsFor(ctx: HomeContext, idea: Idea): IdeaFacts {
  const now = ctx.now ?? new Date();
  const today = now.toISOString().slice(0, 10);
  const weekOut = new Date(now);
  weekOut.setDate(weekOut.getDate() + 7);
  const horizon = weekOut.toISOString().slice(0, 10);
  const items = ctx.items.filter((i) => i.ideaId === idea.id);
  const live = items.filter((i) => !i.pending);
  const dated = datedEntries(live);
  return {
    idea,
    items: live,
    activity: summarizeActivity(idea.id, ctx.activity[idea.id], now),
    openTodos: live.flatMap((i) => (i.kind === 'todos' ? i.todos.filter((t) => !t.done) : [])).length,
    overdue: dated.filter((d) => d.date < today),
    dueSoon: dated.filter((d) => d.date >= today && d.date <= horizon),
    questions: findQuestions(live),
    pending: items.length - live.length,
  };
}

/** Ideas whose title appears in the prompt, longest titles first so "Solar backpack v2" beats "Solar backpack". */
export function mentionedIdeas(prompt: string, ideas: Idea[]): Idea[] {
  const p = prompt.toLowerCase();
  return [...ideas]
    .filter((i) => i.title.trim() && p.includes(i.title.trim().toLowerCase()))
    .sort((a, b) => b.title.length - a.title.length);
}

function activityLine(f: IdeaFacts): string {
  const trend = trendText(f.activity);
  return `${LEVELS[f.activity.level].label}: ${plural(f.activity.thisWeek, 'change')} this week${trend ? ` (${trend})` : ''}.`;
}

function analyzeIdea(f: IdeaFacts): HomeAnswer {
  const kinds = new Map<string, number>();
  for (const i of f.items) kinds.set(i.kind, (kinds.get(i.kind) ?? 0) + 1);
  const contents = Array.from(kinds, ([k, n]) => plural(n, k === 'todos' ? 'to-do list' : k)).join(', ');
  const points = [
    f.items.length ? `On the desk: ${contents}.` : 'The desk is empty. Add a note saying what the idea is and who it is for.',
    activityLine(f),
  ];
  if (f.idea.description?.trim()) points.unshift(`In short: ${f.idea.description.trim()}`);
  if (f.idea.priority) points.push(`Marked ${f.idea.priority} priority.`);
  if (f.openTodos) points.push(`${plural(f.openTodos, 'open to-do')}.`);
  if (f.overdue.length) points.push(`Overdue: ${f.overdue.map((d) => `${d.text} (${fmtDay(d.date)})`).join('; ')}.`);
  if (f.dueSoon.length) points.push(`Due this week: ${f.dueSoon.map((d) => `${d.text} (${fmtDay(d.date)})`).join('; ')}.`);
  if (f.questions.length) points.push(`Open questions: ${f.questions.slice(0, 3).join(' ')}`);
  if (f.pending) points.push(`${plural(f.pending, 'assistant suggestion')} waiting for you to keep or discard.`);

  // Next steps
  if (f.idea.priority === 'high' && (f.activity.level === 'dormant' || f.activity.level === 'quiet'))
    points.push('Next step: it is marked high priority but has gone quiet. Block an hour for it this week, or lower its priority.');
  else if (!f.items.some((i) => i.kind === 'goal')) points.push('Next step: set a goal, so progress has something to measure against.');
  else if (f.activity.level === 'dormant' || f.activity.level === 'quiet') points.push('Next step: it has gone quiet. Pick one small to-do and schedule it this week.');
  else if (f.questions.length > f.openTodos) points.push('Next step: turn the open questions into to-dos (the desk assistant can do it for you).');
  return { heading: `Analysis of ${f.idea.title}`, points, ideaIds: [f.idea.id] };
}

function needsAttention(all: IdeaFacts[]): HomeAnswer {
  const scored = all
    .map((f) => {
      const reasons: string[] = [];
      if (f.overdue.length) reasons.push(`${plural(f.overdue.length, 'overdue item')}`);
      if (f.activity.level === 'dormant' || f.activity.level === 'quiet') reasons.push(`${LEVELS[f.activity.level].label.toLowerCase()}`);
      if (f.pending) reasons.push(`${plural(f.pending, 'suggestion')} to review`);
      if (f.openTodos && f.activity.thisWeek === 0) reasons.push(`${plural(f.openTodos, 'open to-do')} and no changes this week`);
      return { f, reasons, weight: f.overdue.length * 3 + f.pending + (f.activity.level === 'dormant' ? 2 : f.activity.level === 'quiet' ? 1 : 0) };
    })
    .filter((x) => x.reasons.length)
    .sort((a, b) => b.weight - a.weight);
  if (!scored.length) return { heading: 'Nothing needs attention', points: ['Every idea is moving and nothing is overdue.'], ideaIds: [] };
  return {
    heading: 'Ideas that need attention',
    points: scored.map(({ f, reasons }) => `${f.idea.title}: ${reasons.join(', ')}.`),
    ideaIds: scored.map(({ f }) => f.idea.id),
  };
}

function dueThisWeek(all: IdeaFacts[]): HomeAnswer {
  const rows = all.flatMap((f) => [
    ...f.overdue.map((d) => ({ f, d, overdue: true })),
    ...f.dueSoon.map((d) => ({ f, d, overdue: false })),
  ]);
  if (!rows.length) return { heading: 'Nothing due this week', points: ['No to-dos or reminders fall in the next 7 days, and nothing is overdue.'], ideaIds: [] };
  rows.sort((a, b) => a.d.date.localeCompare(b.d.date));
  return {
    heading: 'Due this week',
    points: rows.map(({ f, d, overdue }) => `${overdue ? 'Overdue · ' : ''}${fmtDay(d.date)}: ${d.text} (${f.idea.title})`),
    ideaIds: Array.from(new Set(rows.map(({ f }) => f.idea.id))),
  };
}

function mostActive(all: IdeaFacts[]): HomeAnswer {
  const ranked = [...all].sort((a, b) => b.activity.score - a.activity.score);
  return {
    heading: 'Ideas by activity',
    points: ranked.map((f, n) => `${n + 1}. ${f.idea.title}: ${activityLine(f)}`),
    ideaIds: ranked.map((f) => f.idea.id),
  };
}

function summarizeAll(all: IdeaFacts[]): HomeAnswer {
  return {
    heading: `Your ${plural(all.length, 'idea')}`,
    points: all.map(
      (f) =>
        `${f.idea.title}: ${plural(f.items.length, 'item')}, ${plural(f.openTodos, 'open to-do')}, ${LEVELS[f.activity.level].label.toLowerCase()}${f.idea.tags.length ? `; tagged ${f.idea.tags.join(', ')}` : ''}.`,
    ),
    ideaIds: all.map((f) => f.idea.id),
  };
}

export async function askAboutIdeas(ctx: HomeContext, prompt: string): Promise<HomeAnswer> {
  await simulateNetwork();
  const p = prompt.toLowerCase();
  const all = ctx.ideas.map((i) => factsFor(ctx, i));
  if (!all.length) return { heading: 'No ideas yet', points: ['Start an idea with the + button, then ask me about it.'], ideaIds: [] };

  const named = mentionedIdeas(prompt, ctx.ideas);
  if (named.length === 1) return analyzeIdea(all.find((f) => f.idea.id === named[0].id)!);
  if (named.length > 1) {
    const chosen = all.filter((f) => named.some((n) => n.id === f.idea.id));
    return { ...summarizeAll(chosen), heading: `Comparing ${chosen.map((f) => f.idea.title).join(' and ')}` };
  }
  if (/attention|stuck|neglect|behind|forgot|risk/.test(p)) return needsAttention(all);
  if (/due|deadline|this week|upcoming|reminder|schedule|overdue/.test(p)) return dueThisWeek(all);
  if (/active|busiest|momentum|progress|moving|hot/.test(p)) return mostActive(all);
  if (/summar|overview|all|compare|status/.test(p)) return summarizeAll(all);

  return {
    ...summarizeAll(all),
    heading: 'Here is an overview',
    points: [
      'The offline assistant can analyze an idea you name, list what needs attention, what is due, or what is most active. A connected model will answer free-form questions directly.',
      ...summarizeAll(all).points,
    ],
  };
}
