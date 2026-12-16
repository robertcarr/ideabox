/**
 * Analysis of a single desk item: "what do you think of this sticky?"
 *
 * Like `assistant.ts`, this is a local rule-based stand-in so the prototype
 * works offline. The real version sends the item (and, for context, the rest of
 * the desk) to an LLM and must return the same `ItemAnalysis` shape.
 *
 * An analysis never changes the desk. The person decides whether to pin the
 * feedback as a note or add the suggested to-dos.
 */
import { simulateNetwork } from './api';
import { escapeHtml, itemText, type AssistantContext } from './assistant';
import { itemLabel } from './labels';
import { childrenOf, pathTo } from './folders';
import { domainOf, trackingParams } from './links';
import { cellName, evaluate, isError } from './sheet';
import type { DeskItem, FolderEntry, NewDeskItem } from './types';

export type ItemAction = 'feedback' | 'expand' | 'risks' | 'todos';

export const ITEM_ACTIONS: { action: ItemAction; label: string }[] = [
  { action: 'feedback', label: 'Give feedback' },
  { action: 'expand', label: 'Expand on it' },
  { action: 'risks', label: 'Find risks' },
  { action: 'todos', label: 'Make to-dos' },
];

export interface AnalysisRequest {
  /** A quick action. Ignored when `prompt` names a different one. */
  action?: ItemAction;
  /** Free-form instructions from the person, e.g. "is the price realistic?". */
  prompt?: string;
  /** The button label of the person's own quick question, used as the answer's heading. */
  label?: string;
}

export interface ItemAnalysis {
  action: ItemAction;
  /** One line saying what this is, e.g. "Feedback on Sticky note: …". */
  heading: string;
  /** The analysis itself, as short, separate points. */
  points: string[];
  /** To-dos the person can add, if any. */
  todos: string[];
  /** The person's own instructions, echoed back. */
  prompt?: string;
}

const MAX_POINTS = 5;

const STOPWORDS = new Set(
  'about after again also because before being could doing does every from have into just like more most much only other over same should some than that their them then there these they thing this those through very what when where which while will with would your'.split(' '),
);

/** Which quick action free-form instructions are closest to. */
export function actionForPrompt(prompt: string): ItemAction | null {
  const p = prompt.toLowerCase();
  if (/risk|problem|concern|wrong|fail|danger|weak/.test(p)) return 'risks';
  if (/to-?do|next step|task|action/.test(p)) return 'todos';
  if (/expand|develop|more|idea|brainstorm|elaborate|grow/.test(p)) return 'expand';
  if (/feedback|review|critique|improve|clear|better|think/.test(p)) return 'feedback';
  return null;
}

function sentences(text: string): string[] {
  return text
    .split(/\n|(?<=[.!?])\s+/)
    .map((s) => s.trim())
    .filter((s) => s.length > 2);
}

function keywords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .match(/[a-z]{5,}/g)
      ?.filter((w) => !STOPWORDS.has(w)) ?? [],
  );
}

/** Other items on the desk that share at least two keywords with this one. */
export function relatedItems(item: DeskItem, others: DeskItem[]): DeskItem[] {
  const mine = keywords(itemText(item));
  return others
    .filter((o) => o.id !== item.id && !o.pending)
    .map((o) => ({ o, shared: [...keywords(itemText(o))].filter((w) => mine.has(w)).length }))
    .filter((x) => x.shared >= 2)
    .sort((a, b) => b.shared - a.shared)
    .map((x) => x.o);
}

function feedbackPoints(item: DeskItem, ctx: AssistantContext): string[] {
  const text = itemText(item);
  const body = item.kind === 'note' || item.kind === 'todos' ? text.split('\n').slice(1).join('\n') : text;
  const words = body.split(/\s+/).filter(Boolean).length;
  const points: string[] = [];

  if (item.kind === 'image') points.push('The offline assistant can only read this image’s caption and description, not the picture itself.');
  if (item.kind === 'todos') {
    const open = item.todos.filter((t) => !t.done);
    const undated = open.filter((t) => !t.due).length;
    if (open.length === 0) points.push('Everything on this list is done. Archive it, or add the next steps.');
    if (undated > 0) points.push(`${undated} open to-do${undated === 1 ? ' has' : 's have'} no due date. Dates make them show up on Home and the timeline.`);
  }
  if (item.kind === 'goal') {
    points.push(
      item.done === 0
        ? 'No steps are done yet. Name the first step as a to-do so the goal has a starting point.'
        : `${item.done} of ${item.total} steps done. Write down what “done” means for the last step.`,
    );
  }
  if (item.kind === 'reminder' && new Date(item.at).getTime() < Date.now()) points.push('This reminder’s time has passed. Move it or delete it.');

  if (item.kind === 'sheet') {
    points.push(...sheetPoints(item.cells));
    return points;
  }
  if (item.kind === 'folder') return folderPoints(item.entries);
  if (item.kind === 'link') return linkPoints(item.url, item.title);
  if (item.kind === 'collection') return collectionPoints(ctx.items.filter((i) => i.containerId === item.id));
  if (words > 0 && words < 8) points.push('This is short. Add who it is for and why it matters, so it still makes sense in a month.');
  if (words > 0 && !/\d/.test(body)) points.push('There are no numbers here. A price, weight, date or target would make it testable.');
  if (/\b(maybe|something|stuff|things|somehow|etc)\b/i.test(body)) points.push('Words like “maybe” and “something” hide the decision. Say what you would actually do.');
  if (body.includes('?')) points.push('It is phrased as a question. Decide how you will answer it: who to ask, or what to try.');

  const related = relatedItems(item, ctx.items)[0];
  if (related) points.push(`It is related to “${itemLabel(related)}”. Consider putting them side by side.`);

  if (points.length === 0) points.push('This reads clearly. Add a next step to make it actionable.');
  return points;
}

/** Cells that show an error, like ["B3 (#REF!)"]. */
function sheetErrors(cells: string[][]): string[] {
  const values = evaluate(cells);
  return values.flatMap((row, r) => row.flatMap((v, c) => (isError(v) ? [`${cellName(r, c)} (${v})`] : [])));
}

function sheetPoints(cells: string[][]): string[] {
  const points: string[] = [];
  const errors = sheetErrors(cells);
  const filled = cells.flat().filter((v) => v.trim()).length;
  const formulas = cells.flat().filter((v) => v.trim().startsWith('=')).length;
  const numbers = evaluate(cells).flat().filter((v) => typeof v === 'number').length;
  if (filled === 0) return ['The sheet is empty. Add a header row first, then the numbers.'];
  if (errors.length) points.push(`${errors.length} cell${errors.length === 1 ? ' shows' : 's show'} an error: ${errors.slice(0, 3).join(', ')}. Check those formulas.`);
  if (numbers >= 2 && formulas === 0) points.push('Nothing is calculated yet. A total like =SUM(B2:B5) would show the bottom line.');
  if (cells[0]?.some((v) => /^-?\d/.test(v.trim()))) points.push('The first row holds numbers. A header row with names makes the sheet easier to read and analyze.');
  if (points.length === 0) points.push('The formulas work and the sheet has headers. Consider a row for the assumptions behind these numbers.');
  return points;
}

function folderPoints(entries: FolderEntry[]): string[] {
  const files = entries.filter((e) => e.type === 'file');
  if (entries.length === 0) return ['The folder is empty. Upload files or drop them on it.'];
  const points = ['The assistant can see file and folder names, but not what is inside the files yet.'];
  const loose = childrenOf(entries, null).filter((e) => e.type === 'file').length;
  if (loose > 6) points.push(`${loose} files sit at the top level. Grouping them into subfolders would make them easier to find.`);
  const deepest = Math.max(0, ...entries.map((e) => pathTo(entries, e.parentId).length));
  if (deepest > 3) points.push(`Some files are ${deepest} folders deep. Flatter folders are quicker to browse.`);
  const emptyFolders = entries.filter((e) => e.type === 'folder' && !entries.some((x) => x.parentId === e.id));
  if (emptyFolders.length) points.push(`Empty folders: ${emptyFolders.slice(0, 3).map((f) => f.name).join(', ')}. Fill them or remove them.`);
  const vague = files.filter((f) => /^(untitled|document|image|scan|img|file)[\s_-]?\(?\d*\)?\./i.test(f.name));
  if (vague.length) points.push(`Vague file names, such as “${vague[0].name}”. Names that say what is inside help later.`);
  return points;
}

function linkPoints(url: string, title: string): string[] {
  if (!url) return ['No address yet. Paste or type the website address.'];
  const points = ['The assistant can see the address, but has not read the page itself yet.'];
  if (url.startsWith('http:')) points.push('This link is not secure (http). Use the https version if the site has one.');
  const tracking = trackingParams(url);
  if (tracking.length) points.push(`The address carries tracking parameters (${tracking.join(', ')}). A clean link is shorter and easier to share.`);
  if (!title.trim()) points.push(`Give it a title that says why ${domainOf(url)} matters to this idea.`);
  return points;
}

function collectionPoints(contents: DeskItem[]): string[] {
  if (contents.length === 0) return ['This desk folder is empty. Drag items onto it by their handle to tidy the desk.'];
  const kinds = new Map<string, number>();
  for (const c of contents) kinds.set(c.kind, (kinds.get(c.kind) ?? 0) + 1);
  const summary = Array.from(kinds, ([k, n]) => `${n} ${k}${n === 1 ? '' : 's'}`).join(', ');
  const points = [`It holds ${contents.length} item${contents.length === 1 ? '' : 's'}: ${summary}.`];
  if (contents.length > 12) points.push('That is a lot for one desk folder. Splitting it by topic would make things quicker to find.');
  if (kinds.size >= 4) points.push('It mixes many kinds of item. A name that says what ties them together would help.');
  const openTodos = contents.flatMap((c) => (c.kind === 'todos' ? c.todos.filter((t) => !t.done) : [])).length;
  if (openTodos) points.push(`${openTodos} open to-do${openTodos === 1 ? ' is' : 's are'} tucked away in here. Keep active lists on the desk so they stay visible.`);
  return points;
}

function expandPoints(item: DeskItem): string[] {
  const text = itemText(item).toLowerCase();
  const points = [
    'Who would use this first, and what do they do today instead?',
    'What is the smallest version you could try this week?',
    'What would have to be true for this to work?',
  ];
  if (/what if/.test(text)) points.unshift('List two ways this could fail and one cheap way to test it.');
  if (/sell|price|cost|market|campaign/.test(text)) points.push('What would someone pay, and how could you find out before building it?');
  if (/name|brand/.test(text)) points.push('Check each name for an available domain and trademark before you get attached.');
  return points;
}

const RISK_RULES: [RegExp, string][] = [
  [/battery|charg|lithium/, 'Batteries need safety certification before you can sell them or take them on a plane.'],
  [/rain|water|wet|weather/, 'Waterproofing usually fails at seams and connectors. Test those first.'],
  [/sell|price|cost|market/, 'Margins: compare the cost of parts with what similar products sell for.'],
  [/fabric|strap|material|sew/, 'Durability: test abrasion, UV and repeated folding on the actual material.'],
  [/patent|invent|unique/, 'Prior art: search existing patents and products before spending on prototypes.'],
  [/panel|solar/, 'Solar output drops sharply in shade and at low angles. Check real-world numbers, not peak ratings.'],
];

function riskPoints(item: DeskItem): string[] {
  const text = itemText(item);
  const lower = text.toLowerCase();
  const points = RISK_RULES.filter(([re]) => re.test(lower)).map(([, risk]) => risk);
  const questions = sentences(text).filter((s) => s.endsWith('?'));
  for (const q of questions) points.push(`Unanswered: ${q}`);
  points.push('Assumption check: which part of this has not been tested with a real person yet?');
  return points;
}

function todoTexts(item: DeskItem): string[] {
  if (item.kind === 'sheet') {
    const errors = sheetErrors(item.cells);
    return errors.length ? errors.map((e) => `Fix the formula in ${e}`) : [`Double-check the numbers in: ${item.title}`];
  }
  if (item.kind === 'todos') {
    return item.todos.filter((t) => !t.done && !t.due).map((t) => `Set a due date for: ${t.text}`);
  }
  if (item.kind === 'goal') return [`Define the next step for: ${item.title}`];
  if (item.kind === 'link') return item.url ? [`Read and summarize: ${item.title || domainOf(item.url)}`] : [];
  if (item.kind === 'collection') return [`Review what is in: ${item.title}`];
  if (item.kind === 'folder') {
    const empty = item.entries.filter((e) => e.type === 'folder' && !item.entries.some((x) => x.parentId === e.id));
    return empty.length ? empty.map((f) => `Add files to: ${f.name}`) : [`Review the files in: ${item.title}`];
  }
  return sentences(item.kind === 'note' ? itemText(item).split('\n').slice(1).join('\n') : itemText(item)).map((s) => {
    const clean = s.replace(/[?.!]+$/, '');
    if (/^what if\b/i.test(clean)) return `Explore: ${clean.replace(/^what if\s*/i, '')}`;
    if (s.endsWith('?')) return `Find out: ${clean}`;
    return `Follow up: ${clean}`;
  });
}

const HEADINGS: Record<ItemAction, string> = {
  feedback: 'Feedback on',
  expand: 'Ways to expand',
  risks: 'Risks in',
  todos: 'Next steps for',
};

export async function analyzeItem(ctx: AssistantContext, item: DeskItem, request: AnalysisRequest): Promise<ItemAnalysis> {
  await simulateNetwork();
  const prompt = request.prompt?.trim() || undefined;
  const inferred = prompt ? actionForPrompt(prompt) : null;
  const action = inferred ?? request.action ?? 'feedback';

  let points: string[];
  let todos: string[] = [];
  if (item.kind === 'embed') {
    // The real assistant can read it once Ideaboard is connected to the Google Sheets API.
    return {
      action,
      heading: request.label ? `${request.label}: ${itemLabel(item)}` : `${HEADINGS[action]} ${itemLabel(item)}`,
      points: ['The assistant cannot read embedded Google Sheets yet. Copy the cells you care about and paste them on the desk as a spreadsheet to get feedback on the numbers.'],
      todos: [],
      prompt,
    };
  }
  switch (action) {
    case 'feedback':
      points = feedbackPoints(item, ctx);
      break;
    case 'expand':
      points = expandPoints(item);
      break;
    case 'risks':
      points = riskPoints(item);
      break;
    case 'todos':
      todos = Array.from(new Set(todoTexts(item))).slice(0, MAX_POINTS);
      points = todos.length ? todos : ['There is nothing here to turn into a to-do yet.'];
      break;
  }

  if (prompt && !inferred) {
    points = ['The offline assistant cannot follow free-form instructions yet, so here is general feedback. A connected model will answer your request directly.', ...points];
  }

  return {
    action,
    heading: request.label ? `${request.label}: ${itemLabel(item)}` : `${HEADINGS[action]} ${itemLabel(item)}`,
    points: Array.from(new Set(points)).slice(0, MAX_POINTS + (prompt && !inferred ? 1 : 0)),
    todos,
    prompt,
  };
}

/** What each quick action asks a connected model to do with an item. */
const ACTION_REQUESTS: Record<ItemAction, string> = {
  feedback: 'Give me feedback on this item: what is strong, what is unclear or missing, and how to make it better.',
  expand: 'Suggest ways to expand on this item: ideas, angles or details worth adding.',
  risks: 'What are the risks, weak spots and open questions in this item?',
  todos: 'Turn this item into concrete next steps. Each point is one to-do that starts with a verb.',
};

/** The action and the words to send a connected model for a request from the sparkle panel. */
export function modelRequest(request: AnalysisRequest): { action: ItemAction; text: string; prompt?: string } {
  const prompt = request.prompt?.trim() || undefined;
  const action = (prompt ? actionForPrompt(prompt) : null) ?? request.action ?? 'feedback';
  return { action, text: prompt ?? ACTION_REQUESTS[action], prompt };
}

/** A connected model's answer ("- " lines) as an analysis; for to-dos, each point is also a to-do. */
export function analysisFromAnswer(item: DeskItem, request: AnalysisRequest, answer: string): ItemAnalysis {
  const { action, prompt } = modelRequest(request);
  const lines = answer.split('\n').map((l) => l.trim()).filter(Boolean);
  const bullets = lines.filter((l) => /^([-*•]|\d+[.)])\s+/.test(l)).map((l) => l.replace(/^([-*•]|\d+[.)])\s+/, '').trim());
  const points = (bullets.length ? bullets : lines).filter(Boolean);
  return {
    action,
    heading: request.label ? `${request.label}: ${itemLabel(item)}` : `${HEADINGS[action]} ${itemLabel(item)}`,
    points: points.length ? points : ['The assistant had nothing to add. Try asking in a different way.'],
    todos: action === 'todos' ? points.slice(0, MAX_POINTS) : [],
    prompt,
  };
}

/** The analysis as a note to pin beside the item. */
export function analysisToNote(item: DeskItem, analysis: ItemAnalysis): NewDeskItem {
  const ask = analysis.prompt ? `<p><em>You asked: ${escapeHtml(analysis.prompt)}</em></p>` : '';
  return {
    kind: 'note',
    title: analysis.heading,
    html: `${ask}<ul>${analysis.points.map((p) => `<li><p>${escapeHtml(p)}</p></li>`).join('')}</ul>`,
    createdBy: 'assistant',
    sourceId: item.id,
  } as NewDeskItem;
}

/** The suggested to-dos as a to-do list to pin beside the item. */
export function analysisToTodos(item: DeskItem, analysis: ItemAnalysis): NewDeskItem {
  return {
    kind: 'todos',
    title: analysis.heading,
    todos: analysis.todos.map((text, n) => ({ id: `a${Date.now()}-${n}`, text, done: false })),
    createdBy: 'assistant',
    sourceId: item.id,
  } as NewDeskItem;
}
