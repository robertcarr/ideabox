/**
 * Quick questions on an item's sparkle panel: the app's built-in ones, plus the person's own.
 *
 * A person's question has a short button label, an optional longer question (the label is asked
 * when it is empty), and a scope: every kind of item ('all') or one kind ('note', 'sticky', …),
 * or one of the assistant boxes: the desk's assistant bar ('desk') or Home's ('home'). The boxes'
 * questions are their own: 'all' means all cards, not the boxes.
 * `hideBuiltIn` lists the scopes where the built-in questions are hidden, so the person's own
 * questions replace them there. Saved per person (Settings › Quick questions; the server checks the
 * same limits in backend/src/ideaboard_core/quick_questions.py).
 */
import { ITEM_ACTIONS, type AnalysisRequest } from './analyze';

export type QuickQuestionScope = 'all' | string;

export interface QuickQuestion {
  id: string;
  label: string;
  prompt: string;
  scope: QuickQuestionScope;
}

export interface QuickQuestionSettings {
  questions: QuickQuestion[];
  hideBuiltIn: QuickQuestionScope[];
}

export const QUICK_QUESTION_LIMITS = { label: 40, prompt: 500, count: 40 } as const;

export const EMPTY_QUICK_QUESTIONS: QuickQuestionSettings = { questions: [], hideBuiltIn: [] };

/** One button on the sparkle panel. */
export interface QuickQuestionButton {
  key: string;
  label: string;
  request: AnalysisRequest;
  /** The person's own question (editable), or a built-in one. */
  custom: boolean;
}

/** The assistant boxes with quick questions: the desk's assistant bar and Home's assistant. */
export const ASSISTANT_SCOPES = ['desk', 'home'] as const;
export type AssistantScope = (typeof ASSISTANT_SCOPES)[number];

export function isAssistantScope(scope: QuickQuestionScope): scope is AssistantScope {
  return (ASSISTANT_SCOPES as readonly string[]).includes(scope);
}

export function builtInHidden(settings: QuickQuestionSettings, scope: QuickQuestionScope): boolean {
  if (isAssistantScope(scope) || scope === 'all') return settings.hideBuiltIn.includes(scope);
  return settings.hideBuiltIn.includes('all') || settings.hideBuiltIn.includes(scope);
}

/** The person's own questions for `scope`: for a kind of card, those for all cards first, then the kind's. */
export function customQuestionsFor(settings: QuickQuestionSettings, scope: QuickQuestionScope): QuickQuestion[] {
  const own = settings.questions.filter((q) => q.scope === scope);
  if (isAssistantScope(scope) || scope === 'all') return own;
  return [...settings.questions.filter((q) => q.scope === 'all'), ...own];
}

/** One chip on an assistant box: what it says and what it asks. */
export interface AssistantPrompt {
  key: string;
  label: string;
  prompt: string;
  custom: boolean;
}

/** The chips for an assistant box: its built-in questions (unless hidden), then the person's own. */
export function assistantPromptsFor(settings: QuickQuestionSettings, scope: AssistantScope, builtIn: readonly string[]): AssistantPrompt[] {
  const base = builtInHidden(settings, scope) ? [] : builtIn.map((p) => ({ key: `builtin-${p}`, label: p, prompt: p, custom: false }));
  return [...base, ...customQuestionsFor(settings, scope).map((q) => ({ key: q.id, label: q.label, prompt: q.prompt.trim() || q.label, custom: true }))];
}

/** The buttons for an item of `kind`: built-in ones (unless hidden there), then the person's own. */
export function quickQuestionsFor(settings: QuickQuestionSettings, kind: string): QuickQuestionButton[] {
  const builtIn = builtInHidden(settings, kind)
    ? []
    : ITEM_ACTIONS.map((a) => ({ key: `builtin-${a.action}`, label: a.label, request: { action: a.action }, custom: false }));
  const own = customQuestionsFor(settings, kind).map((q) => ({
    key: q.id,
    label: q.label,
    request: { prompt: q.prompt.trim() || q.label, label: q.label },
    custom: true,
  }));
  return [...builtIn, ...own];
}

export function newQuickQuestionId(): string {
  return `qq-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

/** Adds or replaces a question (by id). */
export function withQuestion(settings: QuickQuestionSettings, question: QuickQuestion): QuickQuestionSettings {
  const clean = { ...question, label: question.label.trim().slice(0, QUICK_QUESTION_LIMITS.label), prompt: question.prompt.trim().slice(0, QUICK_QUESTION_LIMITS.prompt) };
  const exists = settings.questions.some((q) => q.id === question.id);
  return { ...settings, questions: exists ? settings.questions.map((q) => (q.id === question.id ? clean : q)) : [...settings.questions, clean] };
}

export function withoutQuestion(settings: QuickQuestionSettings, id: string): QuickQuestionSettings {
  return { ...settings, questions: settings.questions.filter((q) => q.id !== id) };
}

export function withBuiltInHidden(settings: QuickQuestionSettings, scope: QuickQuestionScope, hidden: boolean): QuickQuestionSettings {
  const rest = settings.hideBuiltIn.filter((s) => s !== scope);
  return { ...settings, hideBuiltIn: hidden ? [...rest, scope] : rest };
}
