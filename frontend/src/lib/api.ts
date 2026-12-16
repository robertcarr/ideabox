/**
 * Data access for the prototype.
 *
 * Everything is kept in the browser's localStorage behind an async API shaped
 * like the real backend will be (API Gateway + Lambda + DynamoDB). Swapping
 * this file for HTTP calls should not require changes to hooks or components.
 */
import { emptyRecord, recordActivity, type ActivityRecord } from './activity';
import { seedActivity, seedData } from './seed';
import type { QuickQuestionSettings } from './quickQuestions';
import type { DeskItem, DeskItemPatch, ID, Idea, IdeaPatch, NewDeskItem } from './types';
import { ideaColors, type IdeaColor } from '../theme/tokens';

const PREFIX = 'ideaboard:v1:';
const KEYS = {
  seeded: `${PREFIX}seeded`,
  ideas: `${PREFIX}ideas`,
  items: (ideaId: ID) => `${PREFIX}items:${ideaId}`,
  activity: (ideaId: ID) => `${PREFIX}activity:${ideaId}`,
  feedback: `${PREFIX}feedback`,
  aiProfile: `${PREFIX}aiProfile`,
  quickQuestions: `${PREFIX}quickQuestions`,
  tour: `${PREFIX}tour`,
};

/** The first-visit tour's storage key in this browser (tests mark it done; see test/setup.ts). */
export const TOUR_KEY = KEYS.tour;

export class StorageFullError extends Error {
  constructor() {
    super('Browser storage is full. Remove a large image and try again.');
    this.name = 'StorageFullError';
  }
}

export class NotFoundError extends Error {
  constructor(what: string) {
    super(`${what} was not found.`);
    this.name = 'NotFoundError';
  }
}

/** Simulated network delay in ms. Tests set this to 0. */
let latency = 150;
export function setLatency(ms: number) {
  latency = ms;
}

export const simulateNetwork = () => (latency > 0 ? new Promise<void>((r) => setTimeout(r, latency)) : Promise.resolve());

export function newId(prefix: string): ID {
  return `${prefix}-${crypto.randomUUID()}`;
}

function read<T>(key: string, fallback: T): T {
  const raw = localStorage.getItem(key);
  if (raw === null) return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function write(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch (err) {
    if (err instanceof DOMException && err.name === 'QuotaExceededError') throw new StorageFullError();
    throw err;
  }
}

function ensureSeeded() {
  if (localStorage.getItem(KEYS.seeded)) return;
  const { ideas, items } = seedData();
  write(KEYS.ideas, ideas);
  for (const idea of ideas) {
    write(
      KEYS.items(idea.id),
      items.filter((i) => i.ideaId === idea.id),
    );
  }
  for (const [ideaId, rec] of Object.entries(seedActivity())) write(KEYS.activity(ideaId), rec);
  localStorage.setItem(KEYS.seeded, '1');
}

/** Counts one change to an idea, for the activity level on Home. */
function logActivity(ideaId: ID) {
  try {
    write(KEYS.activity(ideaId), recordActivity(read<ActivityRecord>(KEYS.activity(ideaId), emptyRecord())));
  } catch {
    // Activity is a nicety; never fail a real change because of it.
  }
}

/** Clears all prototype data. The next call re-seeds the sample content. */
export function resetAll() {
  Object.keys(localStorage)
    .filter((k) => k.startsWith(PREFIX))
    .forEach((k) => localStorage.removeItem(k));
}

// ---- Ideas -----------------------------------------------------------------

export async function listIdeas(): Promise<Idea[]> {
  await simulateNetwork();
  ensureSeeded();
  return read<Idea[]>(KEYS.ideas, []);
}

export async function createIdea(title: string): Promise<Idea> {
  await simulateNetwork();
  ensureSeeded();
  const ideas = read<Idea[]>(KEYS.ideas, []);
  const palette = Object.keys(ideaColors) as IdeaColor[];
  const idea: Idea = {
    id: newId('idea'),
    title: title.trim() || 'Untitled idea',
    tags: [],
    color: palette[ideas.length % palette.length],
    createdAt: new Date().toISOString(),
  };
  write(KEYS.ideas, [...ideas, idea]);
  write(KEYS.items(idea.id), []);
  logActivity(idea.id);
  return idea;
}

export async function updateIdea(id: ID, patch: IdeaPatch & Partial<Pick<Idea, 'color'>>): Promise<Idea> {
  await simulateNetwork();
  const ideas = read<Idea[]>(KEYS.ideas, []);
  const index = ideas.findIndex((i) => i.id === id);
  if (index < 0) throw new NotFoundError('Idea');
  const updated: Idea = { ...ideas[index], ...patch };
  if (updated.priority === undefined) delete updated.priority;
  if (updated.targetDate === undefined) delete updated.targetDate;
  ideas[index] = updated;
  write(KEYS.ideas, ideas);
  logActivity(id);
  return updated;
}

/** Deletes an idea with everything on its desk and its activity. */
export async function deleteIdea(id: ID): Promise<void> {
  await simulateNetwork();
  const ideas = read<Idea[]>(KEYS.ideas, []);
  if (!ideas.some((i) => i.id === id)) throw new NotFoundError('Idea');
  write(
    KEYS.ideas,
    ideas.filter((i) => i.id !== id),
  );
  localStorage.removeItem(KEYS.items(id));
  localStorage.removeItem(KEYS.activity(id));
}

// ---- Desk items --------------------------------------------------------------

export async function listItems(ideaId: ID): Promise<DeskItem[]> {
  await simulateNetwork();
  ensureSeeded();
  return read<DeskItem[]>(KEYS.items(ideaId), []);
}

/** All items across every idea, for the Home dashboard. */
export async function listAllItems(): Promise<DeskItem[]> {
  const ideas = await listIdeas();
  return ideas.flatMap((idea) => read<DeskItem[]>(KEYS.items(idea.id), []));
}

export async function createItem(ideaId: ID, input: NewDeskItem): Promise<DeskItem> {
  await simulateNetwork();
  const items = read<DeskItem[]>(KEYS.items(ideaId), []);
  const z = items.reduce((max, i) => Math.max(max, i.z), 0) + 1;
  const item = {
    x: 120,
    y: 120,
    rotation: 0,
    createdBy: 'user',
    ...input,
    id: newId('item'),
    ideaId,
    z,
  } as DeskItem;
  write(KEYS.items(ideaId), [...items, item]);
  logActivity(ideaId);
  return item;
}

/** Puts back an item exactly as it was, e.g. to undo a delete. */
export async function restoreItem(item: DeskItem): Promise<DeskItem> {
  await simulateNetwork();
  const items = read<DeskItem[]>(KEYS.items(item.ideaId), []).filter((i) => i.id !== item.id);
  write(KEYS.items(item.ideaId), [...items, item]);
  logActivity(item.ideaId);
  return item;
}

export async function updateItem(ideaId: ID, id: ID, patch: DeskItemPatch): Promise<DeskItem> {
  await simulateNetwork();
  const items = read<DeskItem[]>(KEYS.items(ideaId), []);
  const index = items.findIndex((i) => i.id === id);
  if (index < 0) throw new NotFoundError('Item');
  const updated = { ...items[index], ...patch } as DeskItem;
  items[index] = updated;
  write(KEYS.items(ideaId), items);
  logActivity(ideaId);
  return updated;
}

/** Applies several position changes in one write, e.g. after "tidy the desk". */
export async function moveItems(ideaId: ID, moves: { id: ID; x: number; y: number }[]): Promise<DeskItem[]> {
  await simulateNetwork();
  const byId = new Map(moves.map((m) => [m.id, m]));
  const items = read<DeskItem[]>(KEYS.items(ideaId), []).map((i) => {
    const m = byId.get(i.id);
    return m ? { ...i, x: m.x, y: m.y } : i;
  });
  write(KEYS.items(ideaId), items);
  logActivity(ideaId);
  return items;
}

export async function deleteItem(ideaId: ID, id: ID): Promise<void> {
  await simulateNetwork();
  const items = read<DeskItem[]>(KEYS.items(ideaId), []);
  write(
    KEYS.items(ideaId),
    items.filter((i) => i.id !== id),
  );
  logActivity(ideaId);
}

// ---- Activity ----------------------------------------------------------------------

/** Each idea's change history, for the activity level on Home. */
export async function listActivity(): Promise<Record<ID, ActivityRecord>> {
  const ideas = await listIdeas();
  return Object.fromEntries(ideas.map((i) => [i.id, read<ActivityRecord>(KEYS.activity(i.id), emptyRecord())]));
}

/** Everything Home shows, in one call (the same shape as the server's GET /dashboard). */
export async function dashboard(): Promise<{ ideas: Idea[]; items: DeskItem[]; activity: Record<ID, ActivityRecord> }> {
  const [ideas, items, activity] = await Promise.all([listIdeas(), listAllItems(), listActivity()]);
  return { ideas, items, activity };
}

/** Product feedback, kept in this browser when there is no server (local development). */
export async function sendFeedback(input: FeedbackInput): Promise<void> {
  await simulateNetwork();
  write(KEYS.feedback, [...read<object[]>(KEYS.feedback, []), { ...input, createdAt: new Date().toISOString() }]);
}

export interface FeedbackInput {
  rating: number;
  kind: FeedbackKind;
  message: string;
  /** Where in the app it was sent from: "home" or "idea" (never an idea's content). */
  view?: string;
  appVersion?: string;
}

export type FeedbackKind = 'suggestion' | 'missing' | 'problem' | 'praise';

/** The person's own prompt for the AI coach (kept in this browser when there is no server). */
export async function getAiProfile(): Promise<AiProfile> {
  await simulateNetwork();
  return read<AiProfile>(KEYS.aiProfile, { prompt: '' });
}

export async function saveAiProfile(prompt: string): Promise<AiProfile> {
  await simulateNetwork();
  const profile = { prompt: prompt.trim().slice(0, MAX_AI_PROFILE) };
  write(KEYS.aiProfile, profile);
  return profile;
}

/** The person's own quick questions for items (kept in this browser when there is no server). */
export async function getQuickQuestions(): Promise<QuickQuestionSettings> {
  await simulateNetwork();
  return read<QuickQuestionSettings>(KEYS.quickQuestions, { questions: [], hideBuiltIn: [] });
}

export async function saveQuickQuestions(settings: QuickQuestionSettings): Promise<QuickQuestionSettings> {
  await simulateNetwork();
  write(KEYS.quickQuestions, settings);
  return settings;
}

/** Whether the first-visit tour was finished or skipped (in this browser when there is no server). */
export async function getTour(): Promise<TourState> {
  await simulateNetwork();
  return read<TourState>(KEYS.tour, { done: false });
}

export async function setTourDone(done: boolean): Promise<TourState> {
  await simulateNetwork();
  write(KEYS.tour, { done });
  return { done };
}

export interface TourState {
  done: boolean;
}

export interface AiProfile {
  prompt: string;
}

/** Matches the server's limit (backend/src/ideaboard_core/ai_prompts.py). */
export const MAX_AI_PROFILE = 2000;
