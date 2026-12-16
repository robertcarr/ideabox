/**
 * The desk assistant.
 *
 * This is a local, rule-based stand-in so the prototype runs with no backend.
 * The real assistant will call an LLM (Bedrock or another provider) from a
 * Lambda, but it must return the same `AssistantResult` shape, because the
 * permission model lives in that shape:
 *
 * - `newItems` are added to the desk as *pending* items that a person keeps or discards.
 * - `moves` and `tags` change existing content, so they are only applied after
 *   a person confirms them.
 *
 * The assistant never edits or deletes anything directly.
 */
import { findKind, layoutKinds } from '../plugins/registry';
import { simulateNetwork } from './api';
import type { DeskItem, ID, Idea, NewDeskItem } from './types';
import { desk } from '../theme/tokens';

export interface AssistantMove {
  id: ID;
  x: number;
  y: number;
}

export interface AssistantResult {
  /** A short reply to show the person. */
  message: string;
  newItems: NewDeskItem[];
  moves: AssistantMove[];
  tags: string[];
}

export interface AssistantContext {
  idea: Idea;
  items: DeskItem[];
}

export const QUICK_PROMPTS = [
  'Tidy the desk',
  'Turn open questions into to-dos',
  'Suggest tags',
  'Draft a timeline',
  'Summarize this idea',
] as const;

/** The desk assistant bar's built-in quick requests: the AI model's when signed in, else the rules'. */
export function deskQuickPrompts(usesAi: boolean): readonly string[] {
  return usesAi ? AI_QUICK_PROMPTS : QUICK_PROMPTS;
}

/** Quick requests when the AI model answers (signed in): it reads the desk and can add items as suggestions. */
export const AI_QUICK_PROMPTS = [
  'What should I do next?',
  'Turn open questions into to-dos',
  'Draft a timeline',
  'What are the biggest risks?',
  'Summarize this idea',
] as const;

export async function askAssistant(ctx: AssistantContext, prompt: string): Promise<AssistantResult> {
  await simulateNetwork();
  const p = prompt.toLowerCase();
  if (/tidy|arrange|organi[sz]e|group|clean/.test(p)) return tidyResult(ctx.items);
  if (/to-?do|task|question/.test(p)) return questionsResult(ctx.items);
  if (/tag|categor/.test(p)) return tagsResult(ctx);
  if (/timeline|milestone|schedule|plan/.test(p)) return timelineResult(ctx.items);
  return summaryResult(ctx);
}

const empty = (message: string): AssistantResult => ({ message, newItems: [], moves: [], tags: [] });

// ---- Text helpers --------------------------------------------------------------

export { htmlToText } from './text';

/** What the assistant reads for an item (from its plugin's definition). */
export function itemText(item: DeskItem): string {
  const def = findKind(item.kind);
  return def ? def.toText(item as never) : '';
}

/** Sentences or lines that end in a question mark. */
export function findQuestions(items: DeskItem[]): string[] {
  const questions = items
    .filter((i) => !i.pending)
    .flatMap((i) => itemText(i).split(/\n|(?<=[?.!])\s+/))
    .map((s) => s.trim())
    .filter((s) => s.endsWith('?'));
  return Array.from(new Set(questions));
}

// ---- Tidy ----------------------------------------------------------------------

const GAP = 32;
const ORIGIN = { x: 100, y: 24 };

/** Rough rendered height of an item, used only for laying out the tidy grid. */
export function estimateHeight(item: DeskItem): number {
  if (item.collapsed) return desk.collapsedHeight;
  return findKind(item.kind)?.estimateHeight(item as never) ?? 200;
}

/** One column per kind of item, in a fixed order, each stacked top to bottom. */
export function tidyLayout(items: DeskItem[]): AssistantMove[] {
  const moves: AssistantMove[] = [];
  let x = ORIGIN.x;
  for (const { kind, width } of layoutKinds()) {
    // Items tucked into a desk folder are not on the desk, so they are not laid out.
    const column = items.filter((i) => i.kind === kind && !i.pending && !i.containerId).sort((a, b) => a.y - b.y || a.x - b.x);
    if (column.length === 0) continue;
    let y = ORIGIN.y;
    for (const item of column) {
      moves.push({ id: item.id, x, y });
      y += estimateHeight(item) + GAP;
    }
    x += width + GAP * 2;
  }
  return moves;
}

function tidyResult(items: DeskItem[]): AssistantResult {
  const moves = tidyLayout(items).filter((m) => {
    const item = items.find((i) => i.id === m.id);
    return item && (item.x !== m.x || item.y !== m.y);
  });
  if (moves.length === 0) return empty('The desk is already tidy.');
  return {
    ...empty(`I can line up ${moves.length} items in columns by type: notes, to-dos, goals, reminders, sheets, folders, links, stickies, images, then desk folders.`),
    moves,
  };
}

// ---- To-dos from questions -------------------------------------------------------

function questionsResult(items: DeskItem[]): AssistantResult {
  const existing = new Set(items.flatMap((i) => (i.kind === 'todos' ? i.todos.map((t) => t.text) : [])));
  const questions = findQuestions(items).filter((q) => !existing.has(q));
  if (questions.length === 0) return empty('I could not find any open questions on this desk.');
  return {
    ...empty(`I found ${questions.length} open question${questions.length === 1 ? '' : 's'} and drafted a to-do list for them.`),
    newItems: [
      {
        kind: 'todos',
        title: 'Answer open questions',
        todos: questions.map((text, n) => ({ id: `q${n}`, text, done: false })),
        reason: 'Made from questions in your notes and stickies.',
      },
    ],
  };
}

// ---- Tags ------------------------------------------------------------------------

const TAG_RULES: [RegExp, string][] = [
  [/solar|panel|battery|charg|energy/, 'energy'],
  [/trail|hik|outdoor|camp|rain/, 'outdoor'],
  [/sell|price|market|campaign|customer|backer/, 'business'],
  [/fabric|strap|sew|bag|pack/, 'design'],
  [/app|software|website|code/, 'software'],
  [/podcast|episode|record|trailer/, 'media'],
  [/community|neighbo|library|volunteer/, 'community'],
  [/patent|invent/, 'invention'],
];

export function suggestTags(ctx: AssistantContext): string[] {
  const text = [ctx.idea.title, ...ctx.items.map(itemText)].join('\n').toLowerCase();
  const tags = TAG_RULES.filter(([re]) => re.test(text)).map(([, tag]) => tag);
  return tags.filter((t) => !ctx.idea.tags.includes(t)).slice(0, 4);
}

function tagsResult(ctx: AssistantContext): AssistantResult {
  const tags = suggestTags(ctx);
  if (tags.length === 0) return empty('The current tags already cover what is on this desk.');
  return { ...empty(`Based on this desk, I suggest adding: ${tags.join(', ')}.`), tags };
}

// ---- Timeline --------------------------------------------------------------------

interface Dated {
  date: string;
  text: string;
}

export function datedEntries(items: DeskItem[]): Dated[] {
  const entries: Dated[] = [];
  for (const item of items) {
    if (item.pending) continue;
    if (item.kind === 'reminder') entries.push({ date: item.at.slice(0, 10), text: item.text });
    if (item.kind === 'todos') {
      for (const t of item.todos) if (t.due && !t.done) entries.push({ date: t.due, text: t.text });
    }
  }
  return entries.sort((a, b) => a.date.localeCompare(b.date));
}

export const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);

function timelineResult(items: DeskItem[]): AssistantResult {
  const entries = datedEntries(items);
  if (entries.length === 0) return empty('Nothing on this desk has a date yet. Add due dates to to-dos or set a reminder first.');
  const fmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' });
  const html =
    '<ol>' +
    entries
      .map((e) => `<li><p><strong>${escapeHtml(fmt.format(new Date(`${e.date}T12:00:00`)))}</strong> ${escapeHtml(e.text)}</p></li>`)
      .join('') +
    '</ol>';
  return {
    ...empty(`I drafted a timeline from ${entries.length} dated item${entries.length === 1 ? '' : 's'}.`),
    newItems: [{ kind: 'note', title: 'Timeline draft', html, reason: 'Built from due dates and reminders on this desk.' }],
  };
}

// ---- Summary ---------------------------------------------------------------------

function summaryResult(ctx: AssistantContext): AssistantResult {
  const items = ctx.items.filter((i) => !i.pending);
  const openTodos = items.flatMap((i) => (i.kind === 'todos' ? i.todos.filter((t) => !t.done) : [])).length;
  const questions = findQuestions(items).length;
  const next = datedEntries(items)[0];
  const parts = [
    `${items.length} item${items.length === 1 ? '' : 's'} on the desk`,
    `${openTodos} open to-do${openTodos === 1 ? '' : 's'}`,
    `${questions} open question${questions === 1 ? '' : 's'}`,
  ];
  const text = `${parts.join(', ')}.${next ? ` Next up: ${next.text}.` : ''}`;
  return {
    ...empty('Here is a summary. Keep it on the desk if it helps.'),
    newItems: [{ kind: 'sticky', color: 'green', text, reason: 'Summary of this desk.' }],
  };
}
