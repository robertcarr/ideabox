/**
 * The data layer the hooks use, with two implementations:
 * - local (lib/api.ts): the browser's own storage; local development, tests, and no sign-in configured;
 * - remote (lib/remoteApi.ts): the Ideaboard API, once someone is signed in.
 * Hooks never know which one they have (hooks/dataApi.ts provides it).
 */
import type { ActivityRecord } from './activity';
import * as local from './api';
import type { AiProfile, FeedbackInput, TourState } from './api';
import type { QuickQuestionSettings } from './quickQuestions';
import type { DeskItem, DeskItemPatch, ID, Idea, IdeaPatch, NewDeskItem } from './types';

export interface Dashboard {
  ideas: Idea[];
  items: DeskItem[];
  activity: Record<ID, ActivityRecord>;
}

export interface DataApi {
  mode: 'local' | 'remote';
  listIdeas(): Promise<Idea[]>;
  createIdea(title: string): Promise<Idea>;
  updateIdea(id: ID, patch: IdeaPatch): Promise<Idea>;
  deleteIdea(id: ID): Promise<void>;
  listItems(ideaId: ID): Promise<DeskItem[]>;
  createItem(ideaId: ID, input: NewDeskItem): Promise<DeskItem>;
  /** Puts back a deleted item exactly as it was (undo). */
  restoreItem(item: DeskItem): Promise<DeskItem>;
  updateItem(ideaId: ID, id: ID, patch: DeskItemPatch): Promise<DeskItem>;
  moveItems(ideaId: ID, moves: { id: ID; x: number; y: number }[]): Promise<void>;
  deleteItem(ideaId: ID, id: ID): Promise<void>;
  dashboard(): Promise<Dashboard>;
  /**
   * Asks the AI assistant about the person's ideas, or about one desk item (`about`). Absent
   * without a backend: Home and the item sparkle button then answer with built-in rules instead.
   */
  askAssistant?: (question: string, about?: { ideaId: string; itemId?: string }) => Promise<AssistantReply>;
  /** The person's plan, trial and AI allowance. Absent without a backend (local use has no plans). */
  getPlan?: () => Promise<PlanOverview>;
  /** Stripe's checkout page for a plan (the browser goes there). Absent without a backend. */
  startCheckout?: (plan: 'pro' | 'founding', interval: 'month' | 'year') => Promise<string>;
  /** Stripe's page for changing the card or cancelling. */
  openBillingPortal?: () => Promise<string>;
  /** Reads a web page for a link card: title, picture and a short summary. Absent without a backend. */
  previewLink?: (url: string) => Promise<LinkPreview>;
  /** Sends product feedback (the feedback button). */
  sendFeedback(input: FeedbackInput): Promise<void>;
  /** The person's own prompt for the AI coach: who they are, how they work, what they want. */
  getAiProfile(): Promise<AiProfile>;
  saveAiProfile(prompt: string): Promise<AiProfile>;
  /** The person's own quick questions for items, and where the built-in ones are hidden. */
  getQuickQuestions(): Promise<QuickQuestionSettings>;
  saveQuickQuestions(settings: QuickQuestionSettings): Promise<QuickQuestionSettings>;
  /** Whether the person has finished or skipped the first-visit tour. */
  getTour(): Promise<TourState>;
  setTourDone(done: boolean): Promise<TourState>;
}

export interface PlanInfo {
  id: 'free' | 'pro' | 'founding';
  name: string;
  blurb: string;
  /** US dollars; 0 for free. */
  priceMonth: number;
  priceYear: number;
  aiPerMonth: number;
  aiPerDay: number;
}

export interface PlanOverview {
  plan: PlanInfo;
  onTrial: boolean;
  /** When the free Pro trial ends (or ended), ISO time; null once a plan is chosen. */
  trialEndsAt: string | null;
  usage: { aiToday: number; aiMonth: number };
  /** When the day's and the month's AI allowance start again, ISO times (UTC). */
  resets: { day: string; month: string };
  /** Every plan on offer, for comparison. */
  plans: PlanInfo[];
  /** Payment through Stripe; null where payments are not set up. */
  billing?: BillingSummary | null;
  /** Founding spots still open (Founding Pro: Pro at half price). */
  foundingLeft?: number;
}

export interface BillingSummary {
  /** Paying now (active, or Stripe is retrying a card). */
  subscribed: boolean;
  status: string | null;
  plan: 'pro' | 'founding' | null;
  interval: 'month' | 'year' | null;
  /** Has a Stripe customer, so the billing page can open. */
  canManage: boolean;
}

export interface LinkPreview {
  title: string;
  summary: string;
  summaryBy: '' | 'ai' | 'page';
  image: string;
  siteName: string;
}

export interface AssistantReply {
  text: string;
  /** Ideas the answer names, for "Open" links. */
  ideaIds: ID[];
  /** Items the assistant added to desks as suggestions (pending until kept). */
  suggested?: { ideaId: ID; itemId: ID; kind: string }[];
}

export const localDataApi: DataApi = {
  mode: 'local',
  listIdeas: local.listIdeas,
  createIdea: local.createIdea,
  updateIdea: local.updateIdea,
  deleteIdea: local.deleteIdea,
  listItems: local.listItems,
  createItem: local.createItem,
  restoreItem: local.restoreItem,
  updateItem: local.updateItem,
  moveItems: async (ideaId, moves) => {
    await local.moveItems(ideaId, moves);
  },
  deleteItem: local.deleteItem,
  dashboard: local.dashboard,
  sendFeedback: local.sendFeedback,
  getAiProfile: local.getAiProfile,
  saveAiProfile: local.saveAiProfile,
  getQuickQuestions: local.getQuickQuestions,
  saveQuickQuestions: local.saveQuickQuestions,
  getTour: local.getTour,
  setTourDone: local.setTourDone,
};
