/**
 * The DataApi backed by the Ideaboard HTTP API.
 *
 * It keeps each item's version to itself: edits are sent with the version they were based
 * on, so the server refuses an edit made to an out-of-date copy (409) instead of silently
 * overwriting someone else's change. Edits to one item are sent one at a time, in order,
 * so a fast typist never races their own previous save.
 */
import type { AiProfile, TourState } from './api';
import type { QuickQuestionSettings } from './quickQuestions';
import type { AssistantReply, DataApi, Dashboard, LinkPreview, PlanOverview } from './dataApi';
import { trackSignUp } from './analytics';
import type { ApiClient } from './http';
import type { DeskItem, ID, Idea } from './types';

type WireItem = DeskItem & { version?: number };

const path = (part: string) => encodeURIComponent(part);

interface QuestionWire {
  id: string;
  status: 'queued' | 'running' | 'done' | 'error';
  answer?: AssistantReply;
  error?: string;
}

/** How often to check for an answer, and for how long before giving up. */
export const ASSISTANT_POLL = { intervalMs: 1500, timeoutMs: 150_000 };

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

export function createRemoteApi(request: ApiClient): DataApi {
  const versions = new Map<ID, number>();
  const queues = new Map<ID, Promise<unknown>>();

  /** The item without its version (which this module tracks), remembering the version. */
  const fromWire = (raw: WireItem): DeskItem => {
    const { version, ...item } = raw;
    if (typeof version === 'number') versions.set(item.id, version);
    return item as DeskItem;
  };

  /** Runs `task` after any earlier request for the same item has finished. */
  const inOrder = <T>(id: ID, task: () => Promise<T>): Promise<T> => {
    const previous = queues.get(id) ?? Promise.resolve();
    const next = previous.catch(() => undefined).then(task);
    queues.set(
      id,
      next.catch(() => undefined),
    );
    return next;
  };

  /** JSON drops undefined; send null instead so "remove this field" reaches the server. */
  const toWire = (patch: object) => Object.fromEntries(Object.entries(patch).map(([k, v]) => [k, v === undefined ? null : v]));

  const json = (method: string, body?: unknown): RequestInit => ({ method, body: body === undefined ? undefined : JSON.stringify(body) });

  return {
    mode: 'remote',
    listIdeas: async () => {
      const res = await request<{ ideas: Idea[]; newAccount?: boolean }>('/ideas');
      if (res.newAccount) trackSignUp();
      return res.ideas;
    },
    createIdea: async (title) => (await request<{ idea: Idea }>('/ideas', json('POST', { title }))).idea,
    // An undefined priority means "clear it": send null, which JSON keeps.
    updateIdea: async (id, patch) => (await request<{ idea: Idea }>(`/ideas/${path(id)}`, json('PATCH', toWire(patch)))).idea,
    deleteIdea: async (id) => {
      await request(`/ideas/${path(id)}`, json('DELETE'));
    },
    listItems: async (ideaId) => (await request<{ items: WireItem[] }>(`/ideas/${path(ideaId)}/items`)).items.map(fromWire),
    createItem: async (ideaId, input) => fromWire((await request<{ item: WireItem }>(`/ideas/${path(ideaId)}/items`, json('POST', input))).item),
    restoreItem: (item) =>
      inOrder(item.id, async () => fromWire((await request<{ item: WireItem }>(`/ideas/${path(item.ideaId)}/items/${path(item.id)}`, json('PUT', item))).item)),
    updateItem: (ideaId, id, patch) =>
      inOrder(id, async () => {
        const body = { patch: toWire(patch), version: versions.get(id) };
        return fromWire((await request<{ item: WireItem }>(`/ideas/${path(ideaId)}/items/${path(id)}`, json('PATCH', body))).item);
      }),
    moveItems: async (ideaId, moves) => {
      const res = await request<{ items: WireItem[] }>(`/ideas/${path(ideaId)}/moves`, json('POST', { moves }));
      res.items.forEach(fromWire);
    },
    deleteItem: (ideaId, id) =>
      inOrder(id, async () => {
        await request(`/ideas/${path(ideaId)}/items/${path(id)}`, json('DELETE'));
        versions.delete(id);
      }),
    // The server answers in the background (it can take longer than one request may last): start, then check.
    askAssistant: async (question, about) => {
      let q = (await request<{ question: QuestionWire }>('/assistant/questions', json('POST', { question, ...(about ? { about } : {}) }))).question;
      const started = Date.now();
      while (q.status === 'queued' || q.status === 'running') {
        if (Date.now() - started > ASSISTANT_POLL.timeoutMs) throw new Error('The assistant is taking too long. Please try again.');
        await sleep(ASSISTANT_POLL.intervalMs);
        q = (await request<{ question: QuestionWire }>(`/assistant/questions/${path(q.id)}`)).question;
      }
      if (q.status === 'error' || !q.answer) throw new Error(q.error ?? 'The assistant could not answer just now. Please try again.');
      return q.answer;
    },
    getPlan: async () => (await request<{ plan: PlanOverview }>('/me/plan')).plan,
    startCheckout: async (plan, interval) => (await request<{ url: string }>('/billing/checkout', json('POST', { plan, interval }))).url,
    openBillingPortal: async () => (await request<{ url: string }>('/billing/portal', json('POST', {}))).url,
    previewLink: async (url) => (await request<{ preview: LinkPreview }>('/links/preview', json('POST', { url }))).preview,
    getAiProfile: async () => (await request<{ aiProfile: AiProfile }>('/me/ai-profile')).aiProfile,
    getTour: async () => (await request<{ tour: TourState }>('/me/tour')).tour,
    setTourDone: async (done) => (await request<{ tour: TourState }>('/me/tour', json('PUT', { done }))).tour,
    getQuickQuestions: async () => (await request<{ quickQuestions: QuickQuestionSettings }>('/me/quick-questions')).quickQuestions,
    saveQuickQuestions: async (settings) =>
      (await request<{ quickQuestions: QuickQuestionSettings }>('/me/quick-questions', json('PUT', settings))).quickQuestions,
    saveAiProfile: async (prompt) => (await request<{ aiProfile: AiProfile }>('/me/ai-profile', json('PUT', { prompt }))).aiProfile,
    sendFeedback: async (input) => {
      await request('/feedback', json('POST', input));
    },
    dashboard: async (): Promise<Dashboard> => {
      const { newAccount, ...d } = await request<Omit<Dashboard, 'items'> & { items: WireItem[]; newAccount?: boolean }>('/dashboard');
      if (newAccount) trackSignUp();
      return { ...d, items: d.items.map(fromWire) };
    },
  };
}
